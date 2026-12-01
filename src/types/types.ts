export enum API {
  OpenCSV = "open_csv_from_path",
  ParseCSV = "parse_csv_from_path",
  UpdateExpense = "update_expense",
  AddManualExpense = "add_expense_manual",
  RemoveExpense = "remove_expense",
  RemoveBulkExpenses = "remove_bulk_expenses",
  RestoreExpenses = "restore_expenses",
  UpdateBulkExpenses = "update_bulk_expenses",
  SetJsonValue = "store_set_json_value",
  GetJsonValue = "store_get_json_value",
  SaveCSV = "save_csv_to_path",
  SaveBinary = "save_binary_to_path",
  ReadCSVPreview = "read_csv_preview",
  PreviewParseCSV = "preview_csv_parse",
  ExportAllData = "export_all_data",
  ImportAllData = "import_all_data",
  ReadTextFile = "read_text_file",
  ShareStartReceiving = "share_start_receiving",
  ShareStopReceiving = "share_stop_receiving",
  ShareStartDiscovery = "share_start_discovery",
  ShareStopDiscovery = "share_stop_discovery",
  ShareSendData = "share_send_data",
  ShareTestConnection = "share_test_connection",
  ShareRestoreBackup = "share_restore_backup",
  ShareListBackups = "share_list_backups",
  ShareRespondOffer = "share_respond_offer",
  ProfilesList = "profiles_list",
  ProfileCreate = "profile_create",
  ProfileRename = "profile_rename",
  ProfileDelete = "profile_delete",
  LegacyDataState = "legacy_data_state",
  LegacyDataMigrate = "legacy_data_migrate",
  LegacyDataRemove = "legacy_data_remove",
}

export enum KnownStoreKeys {
  MyValue = "my_value",
  Expenses = "expenses",
  ForecastConfig = "forecast_config",
  Stocks = "stocks",
  Grants = "grants",
  RsuVests = "rsu_vests",
  RsuSettlements = "rsu_settlements",
  Sales = "sales",
  BalanceSnapshots = "balance_snapshots",
  CustomCsvDefinitions = "custom_csv_definitions",
  SsdiPayPeriods = "ssdi_pay_periods",
  SsdiConfig = "ssdi_config",
  ImportHistory = "import_history",
  Budgets = "budgets",
  CategorizeRules = "categorize_rules",
}

export type ForecastConfigData = {
  startBalance: number;
  reserve: number;
  startDate: string;
  endDate: string;
  incomeStreams: {
    name?: string;
    amount: number;
    payPeriod: string;
    firstPaycheckDate: string;
    semimonthlyPayday1: number;
    semimonthlyPayday2: number;
    endDate?: string;
  }[];
  expenses: {
    name?: string;
    day: number;
    amount: number;
    period?: string;
    firstDate?: string;
    endDate?: string;
  }[];
};

export type BudgetKind = "tag" | "group";

export type BudgetLine = {
  id: string;
  kind: BudgetKind;
  name: string;
  monthly: number;
};

export type BudgetMap = Record<string, BudgetLine>;

export type CategorizeRuleField = "tag" | "group";

export type CategorizeRule = {
  id: string;
  match: string;
  field: CategorizeRuleField;
  value: string;
  createdAt: string;
};

export type CategorizeRuleMap = Record<string, CategorizeRule>;

export type Expense = {
  id: string;
  amount: number;
  tags: Tag[];
  group?: string;
  date: string;
  description: string;
};

export type StoreExpenseMap = {
  [key: string]: Expense;
};

export enum Mode {
  MONTHLY = "MONTHLY",
  DAILY = "DAILY",
  YEARLY = "YEARLY",
}

export const MODE_LABELS: Record<Mode, string> = {
  [Mode.DAILY]: "Daily",
  [Mode.MONTHLY]: "Monthly",
  [Mode.YEARLY]: "Yearly",
};

export enum ExpenseTag {
  Food = "Food",
  Utilities = "Utilities",
  Rent_Mortgage = "Rent/Mortgage",
  Transportation = "Transportation",
  Entertainment = "Entertainment",
  Health_Med = "Health/Med",
  Shopping = "Shopping",
  Debt = "Debt",
  Gifts = "Gifts",
  Misc = "Misc.",
  Motorcycle = "Motorcycle",
  Work = "Work",
  Gas = "Gas",
  One_Off = "One Off",
  Insurance = "Insurance",
  Credit_Repayment = "Credit Repayment",
  Vacation_Travel = "Vacation/Travel",
}

export enum NonExpenseTags {
  Income = "Income",
  Savings = "Savings",
}

export type Tag = ExpenseTag | NonExpenseTags | string;

export const ALL_TAGS: Tag[] = [...Object.values(ExpenseTag)];

export type Stock = {
  id: string;
  ticker: string;
  currentPrice: number;
};

export type StockMap = {
  [id: string]: Stock;
};

export type VestingFrequency = "monthly" | "quarterly" | "semi-annual" | "annual";

export type VestingSchedule = {
  startDate: string;
  totalYears: number;
  frequency: VestingFrequency;
  distribution: number[];
};

export type Grant = {
  id: string;
  name: string;
  stockId: string;
  grantPrice: number;
  totalShares: number;
  vestingSchedule?: VestingSchedule;
};

export type GrantMap = {
  [id: string]: Grant;
};

export type RsuVest = {
  id: string;
  grantId: string;
  vestDate: string;
  shares: number;
};

export type RsuVestsMap = {
  [id: string]: RsuVest;
};

export type RsuSettlement = {
  id: string;
  grantId: string;
  date: string;
  shares: number;
  basisPrice: number;
  sharesWithheld?: number;
};

export type RsuSettlementsMap = {
  [id: string]: RsuSettlement;
};

export type Sale = {
  id: string;
  stockId: string;
  date: string;
  shares: number;
  salePrice: number;
  basisPrice: number;
};

export type SalesMap = {
  [id: string]: Sale;
};

export type BalanceSnapshot = {
  id: string;
  accountName: string;
  date: string;
  balance: number;
  notes?: string;
  type?: "asset" | "debt";
};

export type BalanceSnapshotsMap = {
  [id: string]: BalanceSnapshot;
};

export type Response<T> = {
  status: number;
  header: string;
  message: T | null;
};

export type DynamicCsvDefinition = {
  id: string;
  name: string;
  hasHeaders: boolean;
  dateColumn: { index: number; format: string };
  descriptionColumn: { index: number };
  amountColumn: { index: number; inverted: boolean };
  tagColumn?: { index: number };
  groupColumn?: { index: number };
  creditDebitColumn?: { index: number; creditQuery: string };
};

export type PreviewResult = {
  row: number;
  expense: Expense | null;
  error: string | null;
};

export type SsdiPayPeriod = {
  id: string;
  beginDate: string;
  endDate: string;
  depositExpenseId: string;
  grossEarnings: number;
};

export type SsdiConfig = {
  year: number;
  sgaByYear: Record<number, number>;
};

export type ImportHistory = string[];
