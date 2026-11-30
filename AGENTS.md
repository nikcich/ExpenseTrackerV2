# expense_tracker_v2

Tauri v2 + React 19 + TypeScript + Vite 7 desktop app for personal expense tracking. Charts via custom D3/SVG components, UI via Chakra UI v3. State via RxJS BehaviorSubjects. Styling via SCSS modules.

## Commands

- `npm run dev` — dev server with hot reload
- `npm run build` — typecheck (`tsc`) then bundle (`vite build`). Run this before committing.
- `npm run tauri` — Tauri CLI passthrough

## Code Standards

- **Strict TypeScript**: `noUnusedLocals` and `noUnusedParameters` are on. Remove unused imports/vars. Use explicit types at module boundaries; inference is fine internally.
- **No comments** in code unless the intent cannot be expressed clearly in the code itself.
- **Path aliases**: `@/*` maps to `src/*`. Always use `@/` imports (e.g. `@/components/GenericPage/GenericPage`, `@/types/types`, `@/hooks/expenses`).

## Architecture & Conventions

### Reusable data-prop-driven components

Components must accept data via props — never call hooks or fetch data internally. This lets them be reused with differently filtered data. The pattern is:

- Page component: calls hooks, transforms data, passes as props
- Card/chart component: pure rendering from props

Existing reusable card components in `src/components/charts/`:
- `ChartCard` — dark card wrapper (var `--bg-panel`, border `--border-color`, border-radius 0.75rem, padding 1.25rem); optional `toolbar` prop renders a right-aligned slot above the chart. `plain` prop strips the chrome (no bg/border/radius/padding) for full-page charts — chart pages use `plain` so the chart renders full-bleed on the page background.
- `BreakdownToggle` — TAGS/GROUPS segmented control (`Breakdown` type); used by tag-based charts to switch aggregation
- `SankeyCard` — accepts `SankeyData`
- `YearToDateChartCard` — accepts `charts` + `groups`
- `GroupedBarChartCard` — accepts `barCharts` + `groups`
- `RangeIncomeExpenseChartCard` — accepts `totalExpenses`/`totalIncome`/`totalSavings`
- `AverageSpendingCard` — accepts `traces` + optional `groupTraces` (toggle shown when provided)
- `TagStackedBarChartCard` — accepts `traces` + optional `groupTraces` (toggle shown when provided)

`CoreTable` (`src/components/DataTable/DataTable.tsx`) is the reusable virtualized expenses table — props: `items: Expense[]`, `selectable?`. It owns selection, sorting, and the quick-wheel radial actions but no search/shell; page components render it inside a `GenericPage`. Used by TableView (with search + type/custom/nav filters), Overview, and InsightsView.

### Record lists

Pages where you create and edit records (Forecast rules, Accounts, RSU) use the shared `src/components/RecordList/RecordList.tsx`: `RecordSection` (title, one-line description, "+ Add" button in the header — omit `onAdd` when a prerequisite is missing and explain it in the list's `empty` text), `RecordList`, `RecordRow` (title, plain-language `summary`, right-aligned `trailing` value, chevron; expands inline to edit; with `expanded={false}` and an `onToggle` it acts as a navigation row), `RecordFields`/`RecordField` (label, `hint`, `error`, `wide`), `RecordActions` (two-click delete with optional `deleteDisabledReason`/custom labels, Cancel, primary save) and `useRecordEditor()` (draft row via `NEW_RECORD`, one open row at a time). Use `NumberInput` for amounts — it keeps the typed text so decimals like "12." work. New records open expanded with the first field focused.

### Styling

- SCSS modules (`.module.scss`). Import as `styles` and use `className={styles.card}`.
- CSS variables: `--bg-panel` (card bg), `--border-color` (card border), `--fg-default` (text). These are defined ONCE in `src/BaseStyles.scss` (`:root`) as aliases to the Chakra semantic tokens (`--chakra-colors-bg-panel` etc.), which are defined in `src/theme.ts` — that file is the single source of truth for all colors. Never hardcode a hex fallback in SCSS; just use `var(--bg-panel)` etc. Use `var(--chakra-colors-border-emphasized)` for the stronger border variant. The full palette is also exposed under raw names (`--bg-base`/`--bg-surface`/`--bg-elevated`/`--bg-overlay`, `--border-subtle`/`--border-default`/`--border-strong`, `--text-primary`/`--text-secondary`/`--text-tertiary`/`--text-disabled`, `--accent-primary(-hover/-muted)`, status `--success`/`--warning`/`--error`/`--info` + `-muted`, and `--shadow-elevation-low/high`) — all aliased to the Chakra tokens except the shadows, which are raw values in BaseStyles.
- Consistent card pattern: background `var(--bg-panel)`, border `1px solid var(--border-color)`, border-radius `0.75rem`, padding `1.25rem`.
- Don't nest cards: inner stat groups (RSU/account/balance tiles inside a card) render flat — labels + values with grid/gap only, no `--bg-panel`/border/radius. Only top-level KPI tiles and interactive widgets get the box. Full-page charts use `ChartCard plain`.
- Form fields follow `.field` > `.fieldLabel` + `.fieldInput` pattern.
- When styling tables, `.table td` has higher specificity than a standalone class like `.eventIncome`, so set base color on `.table` (inherited) rather than on `.table td` directly.
- Card header pattern: `.cardHeader` (flex, space-between, align-center, mb: 1rem), `.cardTitle` (0.95rem, 600 weight).

### Charts

- `BarChart` — props: `x`, `barCharts: [{name, y, color}]`, `horizontal`, `legend`, `legendDirection`
- `LineChart` — same props as BarChart (renders scatter+lines)
- `StackedBarChart` — props: `data` (trace objects), `legend`, `legendDirection`. Also exports `parseStackedFormat()` utility.
- `Sankey` — props: `data: SankeyData`. Exports `SankeyNode`, `SankeyLink`, `SankeyData` types.
- Chart wrapper components add card styling around the chart + forward chart-specific props (legend, legendDirection).

### Data Flow

- All backend/API access is decoupled behind the **`ExpenseTrackerService`** interface (`src/services/ExpenseTrackerService.ts`) — Tauri-agnostic. The Tauri implementation is the only place that imports `@tauri-apps/*`: `TauriService` (`src/services/TauriService.ts`, uses `invoke` + `listen` + dialog/opener plugins). A non-Tauri backend (e.g. HTTP container) would implement the same interface and be passed to the provider.
- `ExpenseTrackerServiceProvider` (`src/services/ServiceProvider.tsx`) wraps `AppRouter` and provides the active service via context. Components/hooks call `useExpenseTrackerService()`. The module-scope store polling layer (can't use React context) reads `getActiveService()` / subscribes to `activeService$` (a `BehaviorSubject`) — same pattern as `mockMode$`. Switching the provider's service triggers an immediate re-fetch of all stores.
- Expenses are stored in Tauri's `tauri-plugin-store` (key `"expenses"`), kept in sync via `createStoreHook` (initial fetch plus the service's `onStoreChanged` events) (renamed from `createTauriStoreHook`).
- Custom RxJS store in `src/store/generic-store.ts` using `BehaviorSubject`. Provides `setState`, `getState`, and a React `useStore(key)` hook. `SettingsStore` (`"settings"`) and `ChartsStore` (`"charts_layout"`) pass a `persistKey`; they hydrate/persist through `getActiveService()` on service change. Other stores (e.g. `NavFilterStore`, `FilterStore`, selection) are in-memory only.
- Hooks in `src/hooks/expenses.ts`: `useExpenses()`, `useFilteredExpenses()`, `useIncome()`, `useFilteredIncome()`, `useSavings()`, `useFilteredSavings()`, `useGetExpenseById()`, `useDateExtents()`.
- Date range: D3 brush scrubber (`BrushScrubber`, styled via `BrushScrubber.module.scss` with theme tokens only — no hex colors in the D3 code; colors are applied with `.style()` so CSS variables resolve). It draws a weekly activity histogram (daily below 120 days visible, sqrt scale), highlights bars inside the selection in `--accent-primary` with pill grips on the edges, horizontal month labels (year at January), and import markers as thin `--info` ticks. Wheel zooms; pan arrows and the zoom-reset pill only appear while zoomed; it collapses to zero height when there is no data. The range is held locally in a `BehaviorSubject` (`instantBrushRange$` in `src/store/store.ts`, no Tauri/backend sync). Consumed via `useDebouncedBrushRange()` from `src/store/store.ts`.
- Tags: `src/utils/tags.ts` exports `useAllTags()` (collects unique tags from all expenses/savings/income + ALL_TAGS enum, reference-stable), `useAllTagsOptions()` (for dropdowns).
- Disabled tags filter: `useDisabledTags()` from `src/store/SettingsStore.ts`. Overview page respects disabled tags when computing chart data.

### Service Layer

- **`ExpenseTrackerService`** interface methods: `getStoreValue`/`setStoreValue`/`onStoreChanged` (the `"store-changed"` event is Tauri-specific; a different backend maps its own change notification here), expense CRUD (`addExpenseManual`, `updateExpense`, `updateBulkExpenses`, `removeExpense`, `removeBulkExpenses`, `restoreExpenses` — re-inserts expenses with their ids, skipping ids that already exist; used for Undo), CSV (`openCsvFromPath`, `parseCsvFromPath`, `saveCsvToPath`, `readTextFile`, `readCsvPreview`, `previewCsvParse`), backup (`exportAllData`, `importAllData`), dialogs (`openFileDialog`, `saveFileDialog`), `revealItemInDir`, `getAppVersion` (`plugin:app|version`), `checkForUpdates`/`installUpdate` (the Tauri updater plugin; `MockService` always reports up-to-date and throws on install). Nearby share: `startShareReceiving`/`stopShareReceiving`, `startShareDiscovery`/`stopShareDiscovery`, `sendShareData`, `testShareConnection`, `respondShareOffer`, `restoreShareBackup`, `listShareBackups`, `onShareEvent` (see "Nearby Share").
- All methods keep the `Response<T>` envelope (`{ status, header, message }`) so call sites do `res.status >= 400` checks — HTTP-like, backend-agnostic.
- Store keys, Tauri command strings, and the import-date/export/import shapes are centralized in `src/types/types.ts` (`API` enum, `KnownStoreKeys`, `Response<T>`).
- To add a new backend: implement `ExpenseTrackerService` and mount `<ExpenseTrackerServiceProvider service={myBackend}>`. If it uses polling/change-notification, `activeService$` handles the store layer re-fetch.
- `MockService` (`src/services/MockService.ts`) is a second implementation — an in-memory store seeded from `createMockData()`, used for demo/screenshot mode. See "Mock Data System".

### Pages

Page components live in `src/pages/`, each in its own directory. All use `<GenericPage>` as the page shell.

**GenericPage props**: `title: string`, `actions?: JSX.Element` (rendered in header next to title), `children`, `footer?: JSX.Element` (bottom slot, typically `<BrushScrubber />`), `hasRange?: boolean` (default true, shows the date range as a pill next to the title — click it to open `DateRangeModal`, ✕ clears it), `needsData?: boolean` (default true, shows empty state when no data). GenericPage decides between children and an empty state from data presence (in range when `hasRange`, otherwise all data); when data exists but not in the selected range it shows "Nothing in this date range" with a "Show all dates" action. Every page, including Overview and Accounts, renders inside `GenericPage`; page-level controls (e.g. Overview's Month/Year/All time) go in `actions`. It also reads `useDebouncedBrushRange()` for the date range subtitle.

Pages breakdown:
- **Overview** (`/`) — Dashboard. Header: a "‹ Nov 2026 ›" period stepper (hidden in All time) next to the Month / Year / All time toggle. Body: SummaryCards (income, spending, net, savings — each with value, comparison vs the previous period, and "this year" in Month view), a "Net by month/year" trend (`NetSparkline`, click a point to select that period via the `Sparkline` `onSelect` prop), Spending by category (`DonutChart`, single click on a slice or legend row opens the transactions) next to a compact Net worth card (RSU + latest account balances as of the period end, top accounts, link to Accounts; hidden when there is no account/RSU data), and **Largest expenses** (top 5 of the period; clicking one opens `EditModal`; "See all N transactions" opens Transactions with a date-range nav filter). A period with no transactions shows a short explanation instead. Uses `computeMonthData`/`computeYearData`/`computeYtdFromExpenses` from `./utils.ts`.
- **Home** (`/`) — Landing page, simple layout.
- **Accounts** (`/accounts`) — net worth from balance snapshots. Three tiles (Net worth, Assets incl. RSU value, Debts), then an **Accounts** record list with one row per account (latest balance, type, last updated, change since the previous entry). Expanding an account shows "Update balance" (date defaults to today) and its history, where each entry can be edited or deleted; "Delete account" removes all of its snapshots via `removeSnapshots(ids)`. "+ Add account" creates the first snapshot. RSU value appears as a read-only row that navigates to the RSU page. A compact net worth sparkline sits at the bottom.
- **RSU** (`/rsu`) — Overview / Records toggle. Overview (`RsuOverview.tsx`): tiles for Yours now (delivered shares at today's price), Waiting to settle (only when some are pending) and Still vesting (with % vs grant price); **Coming up** (vests grouped by month across all grants: a "Next vest" strip for the nearest month with a per-grant breakdown when several grants vest, then one row per following month); **Holdings** rows by grant or stock with a total row; **Gains** rows per stock (vs grant price and vs cost basis); **Vesting forecast** with cumulative and per-year charts side by side (Shares/Dollars toggle; in Dollars a "what if" price slider per stock with reset); a compact **Value over time** chart; and a collapsed **Full vesting schedule** table. With no data, the empty state's "Add your first stock" button opens Records. Records holds Stocks, Grants, Vests, Settlements and Sales, all built on the shared record list (one-line plain-language summaries, inline edit, dependency-aware delete such as "Has 3 vests — delete those first"). The Grants form edits the vesting schedule (start, years, frequency, split preset or custom per-year percentages that must total 100%).
- **SSDI** (`/ssdi`) — SSDI earnings tracker (conditional nav item). Rules live in `src/pages/SSDI/ssdiRules.ts` (`computeMonthlyRows`: spreads each pay period's gross earnings across the days worked, counts trial work months (TWP, 9 within a rolling 60-month window) when a month exceeds the year's SGA limit (`ssdi_config.sgaByYear`, editable in Settings), and derives the cessation month + 2 grace months). UI: header `‹ 2026 ›` year stepper and Export PDF (`ExportReportModal` → `ssdi-report.ts`); tiles for Status (On track / Over the limit), Trial work months (n of 9 with a segmented bar) and Cessation; **Months** (compact `BarChart` with the limit line, then one row per month with a status pill: Under the limit / Trial work month / Grace period / Over the limit); **Pay periods** on the shared record list (rows summarize paid date, dates worked, deposit and gross; incomplete ones are flagged; expand to edit dates/gross; "+ Add pay period" searches income deposits inline and opens the new period for editing); collapsed "How this works".
- **Anomalies** (`/anomalies`) — spikes from `detectAnomalies()`. Three tiles (spikes found, extra spending, the category that spikes most often), a Newest (grouped by month) / Biggest toggle in the header, rows that open the matching transactions in one click, a "Nothing unusual" empty state, and a collapsed "How this works" explaining the current thresholds with a button to Settings.
- **TableView** (`/table-view`, titled "Transactions") — Full data table with virtualized rows (`@tanstack/react-virtual`). Header: Auto-categorize, a Filter menu (checkbox items for Expenses/Income/Savings/Untagged plus Custom filter…, button shows the active-filter count), a visible "New expense" button, and ⋮ with "Delete all transactions…". Selecting rows shows a selection bar (Tag / Group / Edit / Insights / Delete / clear). Deleting is immediate with an Undo toast that calls `restoreExpenses(deleted)` (re-inserts the exact expenses, ids unchanged); Delete all still confirms first and also offers Undo. Sortable columns. `setNavFilter(rules, source)` also records the page it was called from (`returnTo`); on mount TableView takes it once via `takeNavReturn()` in an effect (stored in component state and only set when a path is returned, so StrictMode's double effect and later sidebar visits don't lose it or show a stale link) and shows a "‹ <origin page>" back link that clears the filter and navigates back. Call `setNavFilter` (even with empty rules) before navigating to Transactions whenever a back link is wanted.
- **Data** (`/data`) — Single home for all data I/O, styled with CSS modules. Top to bottom: **Import transactions** (dashed "Choose a CSV file…" button → file chip → "Which bank or format is this?" select grouped into Detected built-in formats and Your formats, preselected when there's only one → Import; the backend message "Added N entries, ignored M duplicate entries" is parsed into an "Imported N transactions · M already here" banner with "View in Transactions" (sets an empty nav filter so Transactions shows a back link); when nothing matches, "Create a format from this file" loads it as the format editor's sample; appends an import date to `importHistory`, consumed by `BrushScrubber` markers, and shows the last import date), **Export & backup** (expenses → CSV via `downloadExpensesCSV`, full-dataset JSON backup via `exportAllData`/`importBackupWithUndo` (`src/utils/backup-import.ts`, also used by Settings → Data), plus the `AutomaticBackups` restore list), **Nearby Share** (`NearbyShareCard`: opens the share modal — see "Nearby Share"), and **CSV formats** — custom `DynamicCsvDefinition`s on the shared record list (rows summarize "date in column 1 · description in 2 · amount in 3"); expanding a row or "+ Add format" opens `CsvFormatEditor.tsx` (props-driven): load a sample CSV, pick columns from dropdowns labeled with real header/sample values (1-based labels, 0-based storage; falls back to number inputs without a sample), date-format presets with examples or a custom strftime string, "First row is a header" / "Flip the sign of amounts" switches, and "Test with sample file" (`previewCsvParse`) showing "N of M rows read" plus a stale note when the form changed. Built-in format keys get friendly labels via `BUILT_IN_LABELS` in `Data.tsx`. The `i` global shortcut navigates here with `{ csvImport: true }`, which auto-opens the file picker.
- **Budget** (`/budget`) — Group-first budgeting. Monthly budgets per group or tag (`BudgetLine`, store key `budgets`, `useBudgets()` in `src/store/store.ts`) compared against forecast and actuals. Pure logic lives in `src/utils/plan-vs-actual.ts` (`computePlanVsActual`); it uses `forecastOccurrences()` from `cash-flow-forecast.ts` for per-month forecast amounts. `totals` are group-based (`budget` = sum of group budgets, `actual` = all spending including ungrouped and unbudgeted groups, so Remaining = budget − actual); tag budgets are optional line items and are not in the totals. Tag actuals use the primary tag (`tagLabel`); group actuals use `group`, with spending that has no group under `UNGROUPED`. Forecast expense rules are matched by `name` (case-insensitive) to a tag in the tag view and to a group in the group view. UI: header has a "‹ Nov 2026 ›" month stepper (last 12 months) and Month / Year to date (budgets × months so far). Tiles: Remaining/Over budget (with days left in the current month), Spent (notes spending outside group budgets), Forecast (only with forecast data). **Budgets** section (Groups/Tags `BreakdownToggle` in the header, default Groups, "+ Add budget"): one row per budget with a progress bar (green, amber from 85%, red when over) and a forecast tick; clicking a row expands it to edit the monthly amount, "See transactions" (date-range + category nav filter into TableView), or delete. **Not budgeted** lists categories with spending but no budget, with "Set budget" prefilled from actual spending (rounded up to $10/month); Ungrouped can't be budgeted. An intro card replaces the list until a budget exists, and "How this works" is a collapsed `<details>`. The Forecast page's name input suggests existing tags and groups (excluding the reserved Income/Savings groups) via a datalist.
- **Forecast** (`/forecast`) — Cash flow forecast using `computeCashFlowForecast()`. CSS-module-styled. Layout: three summary tiles (Ending balance with checking/savings split, Lowest checking with its date — red with an overdraft note when negative, Average monthly surplus), a **Transfers to savings** table (the month-end `transfer` events: date, amount to move, checking/savings after, with the next upcoming one highlighted as "Next: … move $X to savings"), then a **Plan** card (checking balance today, "Keep in checking" = the `reserve` config field — anything above it moves to savings at month end, From/To defaulting to today → +12 months), **Income** and **Expenses** rule lists, a compact **Balance over time** step-line chart (`LineChart` with `lineShape="hv"`, 170px; Checking, Savings and the "Keep in checking" reserve line, one point per day via `buildDailySeries`), and a collapsed **Day-by-day detail** table. Rules (`ForecastRules.tsx`) render as one-line rows summarizing the rule in plain language (`forecastText.ts`, e.g. "$3,200 every 2 weeks, from Jan 3, 2026") that expand inline to edit; new rules open expanded; delete is two-click. Expense names suggest tags and groups (excluding reserved Income/Savings). An intro card replaces the summary and chart until a rule exists.
- **Charts** (`/charts`) — Chart gallery: a responsive grid (`repeat(auto-fill, minmax(320px, 1fr))`) of left-aligned cards, one per widget type. Each card shows the chart name and a chevron, a live **insight** for the selected range from `useChartInsights()` (`chartInsights.ts` — e.g. average monthly spend and the top tag, amount kept and % of income, highest month, biggest category's share, spending so far this year vs the same point last year, savings rate), a small decorative **sparkline preview** (`ChartPreview.tsx` — static SVG per type, no real data), and a one-line description. Names are plain language ("Income vs. expenses", "Average monthly spending", "Money in & out over time", "Spending by category", "Year over year", "Where your money goes"). Clicking a card navigates to `/charts/:type` (`ChartDetail.tsx`): a ‹ Charts back link before the title, an insight strip (the same headline, plus "Click a bar to see the transactions behind it" for widgets with `drillable: true`), then the widget's `Component({ mode })` full-bleed (`ChartCard plain`) with the `BrushScrubber` footer. Widgets with a `modes` list (date-grouped, tag-stacked) get a `SegmentGroup` in the header actions; the selection persists per type in `ChartsStore` (persisted under `charts_layout` as a `modes: Partial<Record<ChartWidgetType, Mode>>` map — no instance/add/remove/layout model). Widget definitions and per-widget data logic live in `src/pages/Charts/widgets.tsx`; each widget renders one of the props-driven chart cards from `src/components/charts/`. An unknown `:type` redirects back to `/charts`. The page renders with `needsData={false}` so the gallery shows even without data.

### Modals

Rendered via `OverlayStore` enum + `GenericModal` pattern in `src/Overlays.tsx`. All modals are mounted simultaneously; each reads `useActiveOverlay()` to self-select visibility. Overlays: `DateRangeModal`, `EditModal`, `ManualModal` (CreateExpenseModal), `TagModal`, `SettingsModal`, `NearbyShareModal`.

- `GenericModal` — Shows semi-transparent backdrop with blur, centers a Chakra `Box`. Reads overlay state via `useActiveOverlay()`. On open it focuses the first focusable element that isn't the header close button.
- `ModalHeader` (`src/components/GenericModal/ModalHeader.tsx`) — every modal starts with it: `title`, optional `description` (plain sentence saying what the modal does and what the action will change), optional `icon`, and a close ✕ (`onClose` defaults to `closeAllOverlays`; pass the modal's own reset handler when it has state to clear). Modal conventions: say what an action replaces or removes before the user commits ("Replaces the existing tags on all 12 expenses"), make the primary button label match the effect ("Remove tags" when the field is empty), show saving with the button's `loading` state rather than swapping content for a spinner, and keep callbacks' dependency lists complete (stale `service`/selection closures were a real bug).
- `SettingsModal` — fullscreen GenericModal in a System Settings style: an icon sidebar (General, Categories, Anomalies, Data) and grouped lists of rows (label + one-line description on the left, control on the right; `Group`/`Row`/`Toggle` helpers in the file). General: sidebar tabs (RSU/SSDI, with the SSDI earnings limit shown only when SSDI is on), compact amounts, demo mode (mock data), version + updates. Categories: searchable switch lists for tags and groups with Show all / Hide all (`disabledTags`/`disabledGroups`). Anomalies: sensitivity fields with a live "N spikes are found" preview and a link to the page. Data: export/import backup and a link to the Data page. Settings is NOT a page route — it's opened from the SideNav gear icon.

- `ExpenseForm` (shared by `CreateExpenseModal`/`EditModal`) — Expense / Income / Savings segmented control at the top (Income/Savings set the reserved group; the Group field only shows for expenses), a large amount field, description, date (defaults to today when creating), group, tags. It owns the footer: an inline "what's missing" hint, optional `extraActions` (EditModal's Previous/Skip), Cancel (`onCancel`, `cancelLabel`) and a primary button labeled by kind ("Add income"). Save is disabled until something changed (tags compared as sets).
- `FilterModal` — "Show transactions that match all/any of these rules" (sets every rule's conjunction; shows "a mix" for legacy mixed rules), rule rows of field · operator · value with a remove button, tags picked with `MultiSelectInput`. NOT is only shown (as a removable pill) on rules that already have `negate`; new rules use the negative operators instead. Incomplete rules are ignored for the live count and on apply; the primary button reads "Show N transactions".

- `AutoCategorizeModal` — suggestions from `computeSuggestions()` are clustered by normalized description + suggested target, so one row covers every matching entry ("Starbucks · 14 entries · $86.40 · Mar – Nov 2026"). Each row has a target dropdown (prefilled with the suggestion, any tag/group selectable), Skip, and "Apply to N" (bulk `updateBulkExpenses`); rows expand to list their entries. Footer: Undo for the last apply (restores the original expenses), Done, and "Apply all N suggestions". Targets hidden in Settings can't be applied and say why. A progress bar tracks reviewed entries.

### Side Navigation

`SideNav.tsx` renders a vertical icon rail at the left edge with a collapse/expand toggle (shows labels when expanded; `navExpanded` setting in `SettingsStore`). The scrollable item region (`navItems`) sits between up/down chevron buttons that page it on click (no visible scrollbar; disabled chevrons dim when at a bound); the footer (hairline above it) holds `NAV_FOOTER_ITEMS` (Data), Settings and "Collapse sidebar"/"Expand sidebar". Sections, icons, labels, and keyboard order all come from `src/types/nav.ts` — the single source of truth: an untitled first section (Overview, Transactions), then Plan (Budget, Forecast), Insights (Charts, Groups, Anomalies), Net worth (Accounts, RSU), Benefits (SSDI); `ALL_NAV_ITEMS` = sections + footer items. All icons come from one set (Lucide, `react-icons/lu`). The current page gets an accent-tinted background and accent icon (hover is neutral grey). `NAV_PAGE_ORDER` (non-conditional items of `ALL_NAV_ITEMS`, in nav order) drives the ArrowUp/Down and `1-9,0` jump shortcuts in `useGlobalShortcuts`, so keyboard order always matches the visual rail. RSU/SSDI items are conditional (hidden unless `rsuTabEnabled`/`ssdiTabEnabled` or data exists; an empty section is hidden). Settings button opens the SettingsModal overlay (not a route). No Import CSV button in sidebar.

### Expense Data Model

```
Expense { id: string; amount: number; tags: Tag[]; group?: string; date: string; description: string }
Tag = ExpenseTag | NonExpenseTags | string
ExpenseTag enum: Food, Utilities, Rent/Mortgage, Transportation, Entertainment, Health/Med, Shopping, Debt, Gifts, Misc, Motorcycle, Work, Gas, One_Off, Insurance, Credit_Repayment, Vacation/Travel
NonExpenseTags: Income, Savings (legacy — no longer offered in tag pickers)
Mode enum: MONTHLY, DAILY, YEARLY
```

**Groups** are a second, orthogonal dimension on top of tags: tags = *what* the money was (Food, Gas), `group` = *what it was part of* (e.g. "Japan Trip", "Bathroom Reno"). An expense belongs to at most one group (free-form string, no enum). The Rust `Expense` struct (`src-tauri/src/model/expense.rs`) mirrors this with `Option<String>` + `#[serde(default)]`, so old stored data without the field deserializes fine. Key pieces:
- `useAllGroups()` in `src/utils/tags.ts` — collects distinct groups from all entries (sorted, reference-stable)
- Bulk assignment: select rows in TableView → "Set Group" → `GroupModal` (Overlay enum) → `UpdateBulkExpenses`
- Per-expense field in `ExpenseForm` (text input with datalist of existing groups)
- `disabledGroups` in SettingsStore — same pattern as `disabledTags`; toggleable per-group in Settings modal when groups exist. Consumed everywhere `disabledTags` is: Overview page filter and `useFilteredExpenses()` (chart pages) — entries whose `group` is disabled are excluded.
- **Groups page** (`/groups`) — user groups in a card grid sorted by most recent activity, with the reserved Income/Savings groups in a separate "Income & savings" section below. Each card shows the name, total (neutral for spending, green when it's a net reimbursement or an Income group, warning color for Savings), a date line ("Mar 3 – 14, 2026 · 12 days · 37 items") and the top 3 tags by share of spending. Click through to `/groups/:groupName` detail (a ‹ Groups back link sits before the title). Both list and detail render via the shared `InsightsView` component (`src/components/InsightsView/`), which is props-driven (takes `items: Expense[]`, plus `variant?: "selection" | "group"` — group variant shows one signed-total stat instead of the Spent/Income/Net/Savings cards, since non-reserved groups can never contain income/savings entries). SelectionInsights page reuses the same `InsightsView` with the default selection variant (‹ Transactions back link). `InsightsView` layout matches Overview: a facts line ("37 transactions · Mar 3 – Nov 12, 2026 · 255 days · $12.40/day spent") with a "‹ All time ›" stepper through the months the items cover, Overview's `SummaryCards` for selections (group variant: total/net reimbursed, per day, largest), Spending by category + a compact "By month" chart, Largest expenses (click to edit), then the full transactions table. Group detail actions: Show in Transactions (sets a nav filter for the group), Rename (inline editor that bulk-updates all items via `UpdateBulkExpenses`; picking an existing name is labeled Merge) and Remove group (immediate, navigates back, Undo toast restores the group on exactly those items) — Rename/Remove are hidden for reserved Income/Savings groups since reassigning those entries would reclassify them.
- Mock data: mock expenses include a "Japan Trip" and "Bathroom Reno" group

Note: "Retirement" was removed from NonExpenseTags and is now treated as a normal expense tag. The `useRetirement`/`useFilteredRetirement` hooks were removed.

### Classification (Income / Savings / Expense)

Classification is **group-based**, with a legacy tag fallback so old stored data keeps working:

- `getExpenseKind(e)` in `src/utils/expense-utils.ts` is the single source of truth: returns `"income"` if `e.group === INCOME_GROUP` (or legacy fallback `tags.includes("Income")`), `"savings"` if `e.group === SAVINGS_GROUP` (or legacy `tags.includes("Savings")`), else `"expense"`. Priority: income before savings.
- Constants: `INCOME_GROUP = "Income"`, `SAVINGS_GROUP = "Savings"` (from `NonExpenseTags`) in `src/utils/expense-utils.ts`.
- All classification consumers route through it: `useExpenses()` (expense-kind only), `useIncome()`, `useSavings()`, Overview utils (`computeMonthData` etc.), Groups page summaries, InsightsView, TableView type filters, DataTable chip coloring (group chip green/yellow/purple by kind).
- Income/savings entries can carry real tags now (e.g. "Paycheck"). To create/reclassify entries, set group to "Income"/"Savings" — via ExpenseForm or TableView "Set Group" bulk action; both modals show a "Will be classified as…" hint when the reserved name is typed (deliberate, not blocked).
- `ALL_TAGS` no longer includes `NonExpenseTags`, and `ExpenseForm`/`TagModal` call `useAllTagsOptions()` without the flag, so pickers never offer the pseudo-tags. `useQuickTag` also skips them. Legacy tags on stored data are still honored by the fallback.

### Mock Data System

A global mock mode exists for screenshots/demos. When enabled via Settings modal, **all data** is replaced with fake data at the lowest possible layer — no page/hook-level mock awareness needed.

**How it works:**
- `MockService` (`src/services/MockService.ts`) is an `ExpenseTrackerService` backed by an in-memory store seeded from `createMockData()`. It returns fake data from `getStoreValue`, and its writes mutate the in-memory store and emit its own store-change events (so all pollers refresh).
- `mockMode$` / `setMockMode(enabled)` live in `src/services/ServiceProvider.tsx` and are the single source of truth.
- `ExpenseTrackerServiceProvider` subscribes to `mockMode$`. When it flips on, the active service (both the context value and `activeService$`) becomes a fresh `MockService`; when off, it reverts to the real service. A new `MockService` instance (fresh data) is created each time mock mode is enabled.
- Because the swap routes through `activeService$`, every store poller re-fetches immediately on toggle — no per-hook mock awareness anywhere.

**Settings and edits in mock mode:** `setValue` in store hooks and `SettingsStore` persistence just call the active service. In mock mode that's `MockService`, so settings and expense edits are held in memory (not persisted) but fully interactive — edit/bulk/tag/delete operations work against the mock store.

**Adding mock data for a new store:**
1. Write a generator function in `src/types/mockExpenses.ts` (takes `startDate`/`endDate` params, no module constants)
2. Add it to the `createMockData()` factory (in `mockExpenses.ts`), which returns a `MockDataMap` keyed by `KnownStoreKeys.*`
3. Rebuild and enable mock mode — no store/poller changes needed. The store hook's `getStoreValue` picks it up automatically.

**Important:** Always derive dates from `startDate` (12 months ago) and `endDate` (today) passed into the generator. Never hardcode dates. `MOCK_DATA_MAP` (a module-load snapshot) is still exported for the demo shims.

**Demo deployment:** `src/demo/main.demo.tsx` calls `setMockMode(true)` before rendering, so the demo build runs entirely on `MockService`. The `@tauri-apps/*` imports in `TauriService` are aliased to `src/demo/shim-*` in `vite.demo.config.ts` (never actually used for data while mock is on).

**MockBanner:** A yellow banner at the top of every page (in `AppRouter.tsx`) shows "⚡ Mock Data Mode — all data is simulated" when mock mode is active. Uses `useSyncExternalStore` to react to `mockMode$` changes.

**Files involved:**
- `src/services/MockService.ts` — in-memory `ExpenseTrackerService` implementation
- `src/services/ServiceProvider.tsx` — `mockMode$`, `setMockMode()`, service swap
- `src/types/mockExpenses.ts` — all mock generators + `createMockData()` factory
- `src/store/SettingsStore.ts` — `mockDataEnabled` boolean
- `src/pages/Settings/SettingsModal.tsx` — Toggle switch + `setMockMode()` call
- `src/AppRouter.tsx` — `MockBanner` component
- `src/demo/main.demo.tsx` — `setMockMode(true)` on boot

### Key Utilities

- `src/utils/expense-utils.ts`: `groupAndSumExpenses(expenses, ...keyFns)`, `byMonth`, `byYear`, `byDay`, `byTag`
- `src/utils/utils.ts`: `chartDateCompare(a, b)` — sorts date-group strings, `parseDate()` — date-fns parser, `createStoreHook<T>()` — polling-based store hooks
- `src/utils/cash-flow-forecast.ts`: `computeCashFlowForecast()` — forecast engine (daily cash flow events from config)
- `src/utils/download.ts`: `downloadExpensesCSV()` — exports expenses to CSV blob; `exportAllData()` / `importAllData()` — full-dataset JSON backup/restore (surfaced on the Data page)
- `src/hooks/useElementSize.ts`: `useElementSize(ref, delay = 90)` — ResizeObserver-backed element size. Coalesces bursts to at most one commit per `delay` ms (plus a trailing commit) and skips no-op/rounded-equal sizes, so chart SVGs don't re-render on every frame of a layout animation (e.g. SideNav expand). Used by `BarChart`, `LineChart`, `StackedBarChart`, and `Sankey`.
- `src/types/mockExpenses.ts`: All mock data generators for the mock system (expenses, RSU, snapshots, forecast config, brush range) and `createMockData()` factory

### Segment Controls

Use Chakra UI's `<SegmentGroup.Root>` for mode toggle buttons. Always pass `{ value, label }` items with readable labels — never raw enum values like "MONTHLY" (use `MODE_LABELS` from `@/types/types` for `Mode`). Pattern:
```tsx
<SegmentGroup.Root value={mode} onValueChange={(e) => setMode(e.value as Mode)}>
  <SegmentGroup.Indicator />
  <SegmentGroup.Items items={Object.values(Mode).map((m) => ({ value: m, label: MODE_LABELS[m] }))} />
</SegmentGroup.Root>
```

### Error Handling

Each page route is wrapped in `<ErrorBoundary>` from `react-error-boundary` in `AppRouter.tsx`.

### Nearby Share (device-to-device transfer)

Sends the full dataset to another device on the same network. Rust lives in `src-tauri/src/share/`: `protocol.rs` (length-prefixed frames, SPAKE2 pairing on a 6-digit code, XChaCha20-Poly1305 encrypted channel), `transfer.rs` (build payload from `ExpenseStore`, backup/apply/restore), `merge.rs` (pure merge/replace rules, unit-tested), `mod.rs` (mDNS `_exptracker._tcp` discovery via `mdns-sd`, receive server, Tauri commands, `share-event` events).
- Flow: receiver starts receiving (shows code) → sender discovers it, enters code, sends an offer with a `TransferSummary` → receiver picks Decline / Save as file / Merge / Replace all → sender streams the export JSON in 256 KB encrypted chunks with a blake3 hash → receiver backs up its data to `<app data>/share-backups/` (last 5 kept), applies it in one store write, emits `store-changed` per key, and replies with a result message. The "Undo" toast calls `share_restore_backup`. "Test connection" (`share_test_connection`) pairs and exchanges `Ping`/`Pong` only — no prompt or data on the receiver, just a toast; wrong codes still count toward the 3-attempt lockout.
- Save as file (`ReceiveDecision::Save`): nothing in the store changes and no backup is made. `transfer::save_to_file` writes the received payload, pretty-printed as the same `{version, data}` JSON that "Export full backup" produces, to the OS Downloads folder (falling back to the app data dir) as `Expense Tracker from <sender> <date>.json` — the sender name is sanitized for use in a path and an existing file is never overwritten (` (2)` suffix). It is saved directly rather than via a save dialog so the sender isn't left waiting on a dialog. Emits `ShareEvent::Saved { path }`; `ShareNotifications` shows a toast with "Show in folder". The file can later be restored with Import backup. `MockShareSimulator` emulates it without touching the mock store.
- Merge: expenses dedupe on the incoming `id` as-is (never re-hashed, so edited and manual entries don't duplicate); on an id match the receiver's version wins except empty `tags`/`group` are filled from the sender. ID-keyed maps and `custom_csv_definitions` add missing ids, `import_history` is unioned, single configs keep the receiver's. Deleted items can come back (no tombstones).
- `settings` and `charts_layout` are never sent and never overwritten (`LOCAL_ONLY_KEYS`).
- UI: `NearbyShareModal` (Overlay `NearbyShareModal`) is symmetric — while it is open the device is both visible (shows its code) and scanning, so there is no send/receive role toggle; incoming offers render inside it. Closing it stops visibility and scanning; an undecided offer counts as declined, but an accepted transfer still finishes (each connection runs in its own task). `NearbyShareCard` on the Data page opens the modal. Backups live in `<app data>/share-backups/` and carry `meta` with reason (`merge`/`replace`/`restore`/`import`), sender and time; `AutomaticBackups` (under Export & Backup) lists them via `share_list_backups` with a two-click Restore. `import_all_data` also backs up first (via `share::backup_before_import`, refusing to import if the backup fails) and returns `backup_path`, which `importBackupWithUndo` uses for its Undo toast. `ShareNotifications` (mounted once in `AppRouter`, outside the router) shows the applied/failed/test toasts, including Undo. Restoring a backup first backs up the current data. In mock mode `MockService` delegates to `MockShareSimulator` (`src/services/MockShareSimulator.ts`), which simulates the whole flow on one machine: a fake code, two fake peers ("Demo MacBook Air" accepts sends, "Demo Desktop" declines), any 6-digit code is accepted, and an incoming offer from "Demo MacBook Air" arrives ~5s after opening the modal (once per open). Its dataset is the current mock data minus ~15% of expenses, plus 25 new ones and 5 shared expenses given a "Weekend Trip" group, so Merge shows added/skipped/filled. Merge/Replace/Restore mutate the in-memory mock store and keep mock backups, so Undo and the restore list work. The simulator mirrors the Rust merge rules in TypeScript — keep them in sync.

### Rust Backend

The Tauri backend lives in `src-tauri/`. Key commands registered: store CRUD (`store_set_json_value`, `store_get_json_value`), CSV operations (`open_csv_from_path`, `parse_csv_from_path`), expense CRUD (`update_expense`, `update_bulk_expenses`, `add_expense_manual`, `remove_expense`, `remove_bulk_expenses`). Expenses stored in local JSON via `tauri-plugin-store`.

### Auto-Updates & Releases

- Auto-update uses `tauri-plugin-updater` + `tauri-plugin-process`, configured in `src-tauri/tauri.conf.json` under `plugins.updater` (`pubkey`, GitHub releases `latest.json` endpoint, `installMode: passive`). The bundle sets `createUpdaterArtifacts: true`.
- Signing key lives OUTSIDE the repo: `~/.tauri/expense-tracker-v2.key` (+ password in `expense-tracker-v2.key-password`). The pubkey is embedded in `tauri.conf.json`. GitHub secrets needed for CI: `TAURI_SIGNING_PRIVATE_KEY` (file contents) + `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
- `.github/workflows/release.yml` builds on `rel-*` branches (matrix: ubuntu appimage/deb, windows nsis/msi, macos dmg/app), extracts the version from the branch name, syncs Tauri/Cargo versions, and publishes with `uploadUpdaterJson: true`.
- The `.opencode/command/release.md` slash command (`/release [major|minor|fix]`) bumps the three version files and pushes a `rel-[version]` branch to trigger a release; CI creates the tagged GitHub release.

### Routing

React Router v7 with `BrowserRouter`. RouteComponent wraps each page with `<Overlays /> + <SideNav /> + <ErrorBoundary>`. Routes are defined via the `Pages` enum (Settings and FileOpener were removed — Settings is a modal, the old FileOpener/CSV-formats page was consolidated into the Data page; the per-chart pages were consolidated into the Charts dashboard).
