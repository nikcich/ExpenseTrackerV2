import type { Expense, PreviewResult, Response } from "@/types/types";

export type Unsubscribe = () => void;

export type FileDialogFilter = {
  name: string;
  extensions: string[];
};

export type OpenFileDialogOptions = {
  multiple?: boolean;
  directory?: boolean;
  filters?: FileDialogFilter[];
};

export type SaveFileDialogOptions = {
  defaultPath?: string;
  filters?: FileDialogFilter[];
};

export type CsvParseResponse = {
  message: string;
  importDate: string;
};

export type ExportAllDataResponse = {
  version: number;
  data: Record<string, unknown>;
};

export type ImportAllDataResponse = {
  imported_keys: string[];
  backup_path?: string;
};

export type Profile = {
  id: string;
  name: string;
};

export type ProfilesResponse = {
  profiles: Profile[];
  schemaVersion: number;
};

export type LegacyMigrationInfo = {
  at: string;
  profileId: string;
  profileName: string;
  expenses: number;
  legacyRemoved: boolean;
};

export type LegacyDataState = {
  present: boolean;
  summary: ShareTransferSummary | null;
  migrated: LegacyMigrationInfo | null;
};

export type MigrationTarget = {
  profileId?: string;
  newProfileName?: string;
};

export type MigrationResult = {
  message: string;
  backupPath: string;
  profileId: string;
  profileName: string;
};

export type UpdateCheckResult = {
  updateAvailable: boolean;
  currentVersion: string;
  latestVersion?: string;
  url?: string;
  body?: string;
};

export type SharePeer = {
  id: string;
  name: string;
  addresses: string[];
  port: number;
};

export type ShareReceiveInfo = {
  code: string;
  deviceName: string;
  port: number;
};

export type ShareSendResult = {
  accepted: boolean;
  message: string;
};

export type ShareTransferSummary = {
  expenses: number;
  otherRecords: number;
  firstDate: string | null;
  lastDate: string | null;
  bytes: number;
};

export type ShareDecision = "decline" | "merge" | "replace" | "save";

export type ShareBackup = {
  path: string;
  createdAt: string | null;
  reason: "merge" | "replace" | "restore" | "import" | "migration" | null;
  fromName: string | null;
  expenses: number;
};

export type ShareEvent =
  | { type: "peerFound"; peer: SharePeer }
  | { type: "peerLost"; id: string }
  | {
      type: "offer";
      offerId: string;
      fromName: string;
      summary: ShareTransferSummary;
      profileId: string;
      profileName: string;
    }
  | { type: "offerExpired"; offerId: string }
  | { type: "applied"; offerId: string; fromName: string; message: string; backupPath: string }
  | { type: "saved"; offerId: string; fromName: string; message: string; path: string }
  | { type: "transferFailed"; offerId: string; fromName: string; reason: string }
  | { type: "pinged"; fromName: string }
  | { type: "backupsChanged" }
  | { type: "receiveStopped"; reason: string };

export interface ExpenseTrackerService {
  getStoreValue<T>(key: string): Promise<Response<T>>;
  setStoreValue<T>(key: string, value: T): Promise<Response<null>>;
  onStoreChanged(callback: (key: string, profile?: string) => void): Unsubscribe;
  withProfile?(profileId: string | null): ExpenseTrackerService;

  addExpenseManual(expense: Expense): Promise<Response<null>>;
  updateExpense(hash: string, expense: Expense): Promise<Response<null>>;
  updateBulkExpenses(
    hashes: string[],
    expenses: Expense[],
  ): Promise<Response<null>>;
  removeExpense(hash: string): Promise<Response<null>>;
  removeBulkExpenses(hashes: string[]): Promise<Response<null>>;
  restoreExpenses(expenses: Expense[]): Promise<Response<number>>;

  openCsvFromPath(
    file: string,
    customDefinitionsJson?: string | null,
  ): Promise<Response<string[]>>;
  parseCsvFromPath(
    path: string,
    csvDefinitionKey: string,
    customDefinitionsJson?: string | null,
  ): Promise<Response<CsvParseResponse>>;
  saveCsvToPath(path: string, content: string): Promise<Response<string>>;
  saveBinaryToPath(path: string, bytes: number[]): Promise<Response<string>>;
  readTextFile(path: string): Promise<Response<string>>;
  readCsvPreview(path: string, rows: number): Promise<Response<string[][]>>;
  previewCsvParse(
    path: string,
    definitionJson: string,
  ): Promise<Response<PreviewResult[]>>;
  exportAllData(): Promise<Response<ExportAllDataResponse>>;
  importAllData(
    data: Record<string, unknown>,
  ): Promise<Response<ImportAllDataResponse>>;

  openFileDialog(options?: OpenFileDialogOptions): Promise<string | string[] | null>;
  saveFileDialog(options?: SaveFileDialogOptions): Promise<string | null>;
  revealItemInDir(path: string): Promise<void>;

  listProfiles(): Promise<Response<ProfilesResponse>>;
  createProfile(name: string): Promise<Response<Profile>>;
  renameProfile(id: string, name: string): Promise<Response<Profile>>;
  deleteProfile(id: string): Promise<Response<{ backupPath?: string | null }>>;
  getLegacyDataState(): Promise<Response<LegacyDataState>>;
  migrateLegacyData(target: MigrationTarget): Promise<Response<MigrationResult>>;
  removeLegacyData(): Promise<Response<{ archivePath: string }>>;

  signOut?(): Promise<void>;

  getAppVersion(): Promise<string>;
  checkForUpdates(): Promise<UpdateCheckResult>;
  installUpdate(): Promise<void>;

  startShareReceiving(): Promise<Response<ShareReceiveInfo>>;
  stopShareReceiving(): Promise<Response<null>>;
  startShareDiscovery(): Promise<Response<null>>;
  stopShareDiscovery(): Promise<Response<null>>;
  sendShareData(peer: SharePeer, code: string): Promise<Response<ShareSendResult>>;
  testShareConnection(peer: SharePeer, code: string): Promise<Response<ShareSendResult>>;
  respondShareOffer(offerId: string, decision: ShareDecision): Promise<Response<null>>;
  restoreShareBackup(path: string): Promise<Response<null>>;
  listShareBackups(): Promise<Response<ShareBackup[]>>;
  onShareEvent(callback: (event: ShareEvent) => void): Unsubscribe;
}