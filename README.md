# Expense Tracker V2

![Logo](./src/assets/logo.png)

Expense Tracker V2 is a desktop application for personal finance management, built with a Rust backend using Tauri and a React frontend. It provides tools for importing, visualizing, analyzing, and managing your financial data locally and securely.

https://github.com/user-attachments/assets/a16ac449-2ff9-4ea4-a426-38aeb624f0c4

## Profiles

Keep separate data sets side by side, for example "Dad", "Mom" and "Child 1". Each profile has its own transactions, budgets, accounts, forecast and settings. Switch from the avatar at the bottom of the sidebar (or **More → Profile** on a phone) and manage them under **Settings → Profiles**. Profiles are for organizing, not security: anyone who can open the app can open any profile.

**Updating from an older version.** Your existing data is not touched. After the update the app opens on an empty "Main" profile and shows a banner: *We found data from a previous version*. Choose **Review and migrate**, say whose data it is (an existing profile or a new one), and it is copied across. The original stays in place, a backup is taken first, running it again never duplicates anything, and you can undo from the notification. Once you've checked everything, **Settings → Data → Remove the old copy** frees the space (an archive file is kept).

## Hosted version (Docker)

The same app can run as a web page served from a container, with your data stored on a mounted volume.

Run the published image:

```bash
docker run -d --name expense-tracker -p 8080:8080 \
  -e AUTH_USERNAME=me -e AUTH_PASSWORD='a long passphrase' \
  -v expense-data:/data \
  ghcr.io/nikcich/expensetrackerv2:latest
# open http://localhost:8080
```

Or with Compose (`cp .env.example .env`, edit the username and password, then `docker compose up -d`). Update with `docker compose pull && docker compose up -d`; your data stays in the volume. To build from source instead, use `docker compose up -d --build` after switching `image:` to `build: .` in `docker-compose.yml`.

Images are published for `linux/amd64` and `linux/arm64`, tagged with each release version and `latest`.

- **Login is required.** The server refuses to start unless `AUTH_USERNAME` and `AUTH_PASSWORD` are set (or you explicitly set `ALLOW_NO_AUTH=true` for a server only you can reach).
- **Put it behind HTTPS** if it's reachable from the internet (Caddy, nginx, Traefik) and set `COOKIE_SECURE=true`. The server does not terminate TLS itself.
- **Data** lives in the `/data` volume (`store.json`, automatic backups, uploads). The file format is the same as the desktop app's `store.json`.
- **Nearby Share** works from the container too (see below), but it needs host networking, so use `docker-compose.nearby-share.yml` on a Linux host.
- Settings: `PORT`, `DATA_DIR`, `COOKIE_SECURE`, `TRUST_PROXY` (see `AGENTS.md`, "Hosted web version").

### Nearby Share from a container

The hosted server can send to and receive from your other devices, acting as one more device on your network. Open **Data → Nearby Share** in the browser; the server then advertises itself and scans for others for as long as that window is open.

Devices find each other with mDNS, a multicast announcement that only travels on the local network. That has three consequences for containers:

1. **Use host networking.** On Docker's default bridge network the container sits on a private network, so its announcements never reach your LAN and no other device sees it. (Tell-tale sign: the device is named `expense-tracker`, the container's own hostname, instead of your machine's name.) With `network_mode: host` it shares the machine's network and appears under the machine's real name and IP. Use [`docker-compose.nearby-share.yml`](./docker-compose.nearby-share.yml), which does this. The `ports:` mapping goes away, so the web UI listens directly on `PORT` (default 8080); change it if another service on that machine already uses it.
2. **Linux hosts only.** Docker Desktop on macOS and Windows runs containers in a VM and does not support host networking in this way. Run the desktop app there instead, or use the hosted server without Nearby Share.
3. **Same subnet.** mDNS does not cross routers or VLANs. Devices on different subnets will not see each other unless your router reflects mDNS (an "mDNS repeater" or "Avahi reflector" setting).

**CasaOS:** import [`casaos/docker-compose.yml`](./casaos/docker-compose.yml), which already uses host networking.

**If a device does not show up**, check from another computer on the same network while Nearby Share is open on the server:

```bash
# macOS
dns-sd -B _exptracker._tcp local.
# Linux (needs avahi-utils)
avahi-browse -rt _exptracker._tcp
```

You should see one entry per device that has Nearby Share open. If the server is missing, work down this list:

| What you see | Likely cause |
|---|---|
| Nothing from the server, and its name in the app is the container name | Bridge network. Switch to host networking and recreate the container. |
| Server listed, but its address starts with `172.` | Same: bridge network. |
| Works from devices on the same subnet but not across subnets | The router is not forwarding mDNS (UDP 5353 multicast). Enable an mDNS reflector. |
| Server is listed but sending fails or times out | A firewall on the host is blocking the share port. It changes each time Nearby Share opens, so allow inbound TCP from your LAN (for example with `ufw`, allow from `192.168.0.0/16`). |
| Listed on one device but not the other direction | Check the firewall on the device that cannot see the other (mDNS is UDP 5353). |

For development without Docker: `cd src-tauri && AUTH_USERNAME=me AUTH_PASSWORD=pw DATA_DIR=./data STATIC_DIR=../dist-web cargo run -p expense_server`, then `npm run build:web` (or `npm run dev:web`, which proxies `/api` to port 8080).

## Install

**Desktop app:** download the installer for your platform from the [latest release](https://github.com/nikcich/ExpenseTrackerV2/releases/latest). Installed apps update themselves.

**Self-hosted (web, Docker):** run it on your own server or NAS and use it from any browser. The image is published for `linux/amd64` and `linux/arm64` on [GitHub Container Registry](https://github.com/nikcich/ExpenseTrackerV2/pkgs/container/expensetrackerv2).

```bash
docker run -d --name expense-tracker -p 8080:8080 \
  -e AUTH_USERNAME=me -e AUTH_PASSWORD='a long passphrase' \
  -v expense-data:/data \
  ghcr.io/nikcich/expensetrackerv2:latest
```

Compose files, CasaOS, Nearby Share and security notes are in [Hosted version](#hosted-version-docker) below.

## Features

- **Cross-Platform:** Runs on Windows, macOS, and Linux thanks to the Tauri framework.
- **Local & Private:** All data is stored on your machine using `tauri-plugin-store`. Nothing leaves your computer.
- **Auto-Updates:** Signed releases are published to GitHub; the app checks for and installs updates itself.

### Importing & data management

The **Data** page is the single home for all data I/O:

- **CSV Import:** Pick a file, choose a format, and parse. Predefined formats cover providers like Wells Fargo, American Express, and Capital One; custom formats are supported. Entries that already exist are skipped (each expense is identified by a deterministic hash of its description, date, and amount). Import dates are recorded and shown as markers on the date scrubber.
- **CSV Format Designer:** Preview a CSV, build or edit custom format definitions, and run a parse preview before importing.
- **Export & Backup:** Export expenses to CSV, or back up and restore the full dataset (expenses, accounts, RSU, forecast config, etc.) as JSON.

### Transactions

- **Transactions table:** A virtualized, sortable table with a search box, type filters (expenses / income / savings), and a rule-based filter builder (AND/OR conjunctions over fields such as amount, tag, group, description, date).
- **Full CRUD** with bulk edit, bulk delete, bulk tagging, and bulk group assignment.
- **Quick wheel:** A radial action menu on table rows for fast tagging and actions.
- **Auto-categorize:** Suggests tags or groups for uncategorized entries by matching their descriptions against ones you've already categorized; review and accept suggestions in bulk.
- **Global search** (`Ctrl/Cmd+K`) across transactions.

### Tags, groups & classification

- **Tags** describe *what* the money was (Food, Gas, …).
- **Groups** are a second, orthogonal dimension describing *what it was part of* (e.g. "Japan Trip", "Bathroom Reno"). An entry belongs to at most one group.
- **Classification:** Entries are classified as Income, Savings, or Expense by their group (the reserved `Income` and `Savings` groups), with a fallback for legacy `Income`/`Savings` tags on older data. Income and savings entries can carry real tags too.
- **Groups page:** A card per group with its signed total, drilling into a detail view with insights, rename, and clear-group actions.
- **Settings** let you disable individual tags and groups so they are excluded from charts and the overview.

### Visualization (pure D3/SVG)

All charts are custom-built with D3 and SVG. Hover tooltips show label and value, and **double-clicking a bar or segment drills into the Transactions table**, pre-filtered to that category and period.

- **Overview:** Summary cards for income, spending, net, and savings (each with previous-period and year-to-date deltas), a spending-by-tag donut, month navigation, a net-worth sparkline, and an investments card.
- **Charts gallery:** A grid of chart types with preview thumbnails, opening full-page:
  - Average Monthly Spending (tags or groups)
  - Income vs Expenses
  - Date Grouped Expenses (daily / monthly / yearly)
  - Expenses by Tag (stacked, tags or groups)
  - Year To Date
  - Cash Flow Sankey
- **Date range:** A brush scrubber at the bottom of data pages selects the range for all views, with a date-picker modal for precise control.

### Planning & analysis

- **Budget:** Group-first budgeting. Set monthly budgets per group (and optionally per tag as line items), then compare **budget vs. forecast vs. actual** in one place for a month or year to date. The summary tiles are group-based: budgeted, spent, remaining or over budget (budgeted minus total spent, so spending in groups with no budget counts against you), forecast, and income. A stacked chart (one bar each for budget, forecast, and actual, split by group or tag with a toggle that defaults to groups) and variance tables show where you are over or under plan; double-clicking a row drills into its transactions. A forecast expense is matched to a tag or group by its name, so name forecast expenses after the group (or tag) they represent. The name field suggests both, and a name matching neither still shows under its own name.
- **Forecast:** A daily cash-flow projection built from income streams (weekly, bi-weekly, semi-monthly, monthly, …) and recurring expenses, with a starting balance and reserve.
- **Anomaly Detection:** Flags a category's month when its total is far above that category's normal month. The "typical" amount is the **median of the trailing N months** (default 12); a month is flagged when it exceeds **X times** typical or **$Y over** typical. Thresholds and window are configurable under Settings and persist across restarts. Double-click a flagged row to drill into the transactions.

### Net worth & income tracking

- **Accounts:** Track net worth via asset and debt balance snapshots over time.
- **RSU:** Stocks, grants with vesting schedules, vests, settlements, sales, appreciation, and forecasts. The tab appears when enabled in Settings or when data exists.
- **SSDI:** Track SSDI income deposits against monthly SGA (substantial gainful activity) limits. Same visibility rule as RSU.

### Navigation

- A collapsible **side rail** grouped into sections, with Settings fixed at the bottom.
- **Keyboard shortcuts** (press `?` in the app for the full list): `↑`/`↓` move between pages, `1`–`9`/`0` jump to a page, `n` new expense, `i` import CSV, `s` settings, `Ctrl/Cmd+K` search.

### Mock Data Mode

A settings toggle replaces **all data** with simulated sample data at the service layer, so no page or hook is mock-aware. Edits work in memory but are never persisted, and a banner indicates the simulated state. The same mode powers the browser-hosted demo build (`npm run build:demo`), which is deployed to GitHub Pages from `master`.

## Tech Stack

- **Backend:** Rust, Tauri v2 (`tauri-plugin-store`, dialog, opener, updater, process)
- **Frontend:** React 19, TypeScript (strict), Vite 7
- **UI & Styling:** Chakra UI v3, SCSS modules
- **State Management:** RxJS `BehaviorSubject` stores with custom React hooks
- **Charting:** D3.js with custom SVG rendering
- **Routing:** React Router v7
- **Other:** date-fns, `@tanstack/react-virtual`

## Architecture

- **Service layer:** All backend access goes through the `ExpenseTrackerService` interface (`src/services/`). `TauriService` is the only file importing `@tauri-apps/*`; `MockService` is an in-memory implementation used for mock mode and the demo. A different backend (e.g. HTTP) can be supplied by implementing the same interface.
- **Props-driven components:** Pages call hooks and transform data; cards and charts render purely from props, so they can be reused with differently filtered data.
- **Classification** goes through a single function (`getExpenseKind`), so income, savings, and expense totals agree everywhere.

## Project Structure

The repository contains both the frontend and backend:

- `src/`: The React/TypeScript frontend.
  - `pages/`: One directory per page (Overview, TableView, Groups, Accounts, Budget, Forecast, Anomalies, Charts, RSU, SSDI, Data, Settings).
  - `components/`: Shared UI, including the chart primitives, data table, modals, and side navigation.
  - `services/`: The service interface plus Tauri and mock implementations.
  - `store/`: RxJS stores (settings, filters, selection, overlays, date range).
  - `utils/`: Pure logic (classification, forecasting, anomalies, auto-categorize, filter rules, RSU forecasting).
  - `types/`: Shared types, route/nav definitions, and mock data generators.
- `src-tauri/`: The Rust backend: store persistence, CSV parsing and format definitions, expense CRUD commands, and app lifecycle.

## Getting Started

### Prerequisites

- **Rust:** Install via [rustup](https://rustup.rs/).
- **Node.js:** Install Node.js and `npm`.
- **Tauri prerequisites:** Platform-specific system libraries are listed in the [Tauri docs](https://tauri.app/start/prerequisites/).

### Installation & Setup

1.  Clone the repository:

    ```shell
    git clone https://github.com/nikcich/ExpenseTrackerV2.git
    cd ExpenseTrackerV2
    ```

2.  Install the frontend dependencies:

    ```shell
    npm install
    ```

## Usage

### Development

Run the full desktop app with hot reload:

```shell
npm run tauri dev
```

Or run just the frontend in a browser:

```shell
npm run dev
```

### Type-check and bundle

```shell
npm run build
```

### Building for Production

```shell
npm run tauri build
```

### Demo build

Build the browser-only demo (runs entirely on mock data):

```shell
npm run build:demo
```

## Releases

Pushing a `rel-<version>` branch triggers the GitHub Actions release workflow, which builds installers for Linux (AppImage, deb), Windows (NSIS, MSI), and macOS (dmg, app), signs the updater artifacts, and publishes a tagged GitHub release with a `latest.json` the in-app updater reads.
