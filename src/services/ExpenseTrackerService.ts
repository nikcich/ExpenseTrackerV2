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
};

export type ShareEvent =
  | { type: "peerFound"; peer: SharePeer }
  | { type: "peerLost"; id: string }
  | { type: "offer"; offerId: string; fromName: string; description: string }
  | { type: "offerExpired"; offerId: string }
  | { type: "received"; fromName: string; message: string }
  | { type: "receiveStopped"; reason: string };

export interface ExpenseTrackerService {
  getStoreValue<T>(key: string): Promise<Response<T>>;
  setStoreValue<T>(key: string, value: T): Promise<Response<null>>;
  onStoreChanged(callback: (key: string) => void): Unsubscribe;

  addExpenseManual(expense: Expense): Promise<Response<null>>;
  updateExpense(hash: string, expense: Expense): Promise<Response<null>>;
  updateBulkExpenses(
    hashes: string[],
    expenses: Expense[],
  ): Promise<Response<null>>;
  removeExpense(hash: string): Promise<Response<null>>;
  removeBulkExpenses(hashes: string[]): Promise<Response<null>>;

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

  getAppVersion(): Promise<string>;
  checkForUpdates(): Promise<UpdateCheckResult>;
  installUpdate(): Promise<void>;

  startShareReceiving(): Promise<Response<ShareReceiveInfo>>;
  stopShareReceiving(): Promise<Response<null>>;
  startShareDiscovery(): Promise<Response<null>>;
  stopShareDiscovery(): Promise<Response<null>>;
  sendShareTest(
    peer: SharePeer,
    code: string,
    message: string,
  ): Promise<Response<ShareSendResult>>;
  respondShareOffer(offerId: string, accept: boolean): Promise<Response<null>>;
  onShareEvent(callback: (event: ShareEvent) => void): Unsubscribe;
}