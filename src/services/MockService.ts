import { BehaviorSubject } from "rxjs";
import { KnownStoreKeys, type Expense, type PreviewResult, type Response } from "@/types/types";
import { createMockData } from "@/types/mockExpenses";
import { MockShareSimulator } from "./MockShareSimulator";
import type {
  CsvParseResponse,
  ExpenseTrackerService,
  ExportAllDataResponse,
  ImportAllDataResponse,
  LegacyDataState,
  MigrationResult,
  OpenFileDialogOptions,
  Profile,
  ProfilesResponse,
  SaveFileDialogOptions,
  ShareBackup,
  ShareDecision,
  ShareEvent,
  SharePeer,
  ShareReceiveInfo,
  ShareSendResult,
  Unsubscribe,
  UpdateCheckResult,
} from "./ExpenseTrackerService";

const ok = <T>(message: T): Response<T> => ({
  status: 200,
  header: "OK",
  message,
});

const error = <T>(header: string, status = 500): Response<T> => ({
  status,
  header,
  message: null,
});

const downloadBlob =(blob: Blob, path: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = path.split(/[\\/]/).pop() ?? "download";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export class MockService implements ExpenseTrackerService {
  private store: Record<string, unknown> = createMockData();
  private changed$ = new BehaviorSubject<string | null>(null);
  private share = new MockShareSimulator(
    () => this.store,
    (next) => this.replaceStore(next),
  );

  private replaceStore(next: Record<string, unknown>) {
    const keys = new Set([...Object.keys(this.store), ...Object.keys(next)]);
    this.store = next;
    keys.forEach((key) => this.changed$.next(key));
  }

  private expensesMap(): Record<string, Expense> {
    return this.store[KnownStoreKeys.Expenses] as Record<string, Expense>;
  }

  async getStoreValue<T>(key: string): Promise<Response<T>> {
    const value = this.store[key];
    if (value === undefined) return error(`No mock data for key "${key}"`, 404);
    return ok(value as T);
  }

  async setStoreValue<T>(key: string, value: T): Promise<Response<null>> {
    this.store[key] = value;
    this.changed$.next(key);
    return ok(null);
  }

  onStoreChanged(callback: (key: string, profile?: string) => void): Unsubscribe {
    const subscription = this.changed$.subscribe((key) => {
      if (key !== null) callback(key);
    });
    return () => subscription.unsubscribe();
  }

  async addExpenseManual(expense: Expense): Promise<Response<null>> {
    const expenses = { ...this.expensesMap() };
    expenses[expense.id] = expense;
    this.store[KnownStoreKeys.Expenses] = expenses;
    this.changed$.next(KnownStoreKeys.Expenses);
    return ok(null);
  }

  async updateExpense(hash: string, expense: Expense): Promise<Response<null>> {
    await this.updateBulkExpenses([hash], [expense]);
    return ok(null);
  }

  async updateBulkExpenses(
    hashes: string[],
    expenses: Expense[],
  ): Promise<Response<null>> {
    const map = { ...this.expensesMap() };
    for (let i = 0; i < hashes.length; i++) {
      if (hashes[i] in map) map[hashes[i]] = expenses[i];
    }
    this.store[KnownStoreKeys.Expenses] = map;
    this.changed$.next(KnownStoreKeys.Expenses);
    return ok(null);
  }

  async removeExpense(hash: string): Promise<Response<null>> {
    await this.removeBulkExpenses([hash]);
    return ok(null);
  }

  async removeBulkExpenses(hashes: string[]): Promise<Response<null>> {
    const map = { ...this.expensesMap() };
    for (const hash of hashes) {
      delete map[hash];
    }
    this.store[KnownStoreKeys.Expenses] = map;
    this.changed$.next(KnownStoreKeys.Expenses);
    return ok(null);
  }

  async restoreExpenses(expenses: Expense[]): Promise<Response<number>> {
    const map = { ...this.expensesMap() };
    let restored = 0;
    for (const expense of expenses) {
      if (!expense.id || expense.id in map) continue;
      map[expense.id] = expense;
      restored++;
    }
    this.store[KnownStoreKeys.Expenses] = map;
    this.changed$.next(KnownStoreKeys.Expenses);
    return ok(restored);
  }

  async openCsvFromPath(
    _file: string,
    _customDefinitionsJson?: string | null,
  ): Promise<Response<string[]>> {
    return error("CSV import is not available in mock mode");
  }

  async parseCsvFromPath(
    _path: string,
    _csvDefinitionKey: string,
    _customDefinitionsJson?: string | null,
  ): Promise<Response<CsvParseResponse>> {
    return error("CSV import is not available in mock mode");
  }

  async saveCsvToPath(path: string, content: string): Promise<Response<string>> {
    downloadBlob(new Blob([content], { type: "text/plain;charset=utf-8" }), path);
    return { status: 200, header: "", message: path };
  }

  async saveBinaryToPath(path: string, bytes: number[]): Promise<Response<string>> {
    downloadBlob(new Blob([new Uint8Array(bytes)]), path);
    return { status: 200, header: "", message: path };
  }

  async readTextFile(_path: string): Promise<Response<string>> {
    return error("File reading is not available in mock mode");
  }

  async readCsvPreview(_path: string, _rows: number): Promise<Response<string[][]>> {
    return error("CSV preview is not available in mock mode");
  }

  async previewCsvParse(
    _path: string,
    _definitionJson: string,
  ): Promise<Response<PreviewResult[]>> {
    return error("CSV preview is not available in mock mode");
  }

  async exportAllData(): Promise<Response<ExportAllDataResponse>> {
    return ok({ version: 1, data: this.store as Record<string, unknown> });
  }

  async importAllData(
    data: Record<string, unknown>,
  ): Promise<Response<ImportAllDataResponse>> {
    const importedKeys: string[] = [];
    for (const [key, value] of Object.entries(data)) {
      this.store[key] = value;
      importedKeys.push(key);
      this.changed$.next(key);
    }
    return ok({ imported_keys: importedKeys });
  }

  async openFileDialog(_options?: OpenFileDialogOptions): Promise<string[] | string | null> {
    return null;
  }

  async saveFileDialog(options?: SaveFileDialogOptions): Promise<string | null> {
    return options?.defaultPath ?? "download";
  }

  async revealItemInDir(_path: string): Promise<void> {}

  async listProfiles(): Promise<Response<ProfilesResponse>> {
    return { status: 200, header: "Profiles", message: { profiles: [{ id: "demo", name: "Demo" }], schemaVersion: 2 } };
  }

  async createProfile(): Promise<Response<Profile>> {
    return { status: 500, header: "Profiles aren't available in demo mode", message: null as unknown as Profile };
  }

  async renameProfile(): Promise<Response<Profile>> {
    return { status: 500, header: "Profiles aren't available in demo mode", message: null as unknown as Profile };
  }

  async deleteProfile(): Promise<Response<{ backupPath?: string | null }>> {
    return { status: 500, header: "Profiles aren't available in demo mode", message: { backupPath: null } };
  }

  async getLegacyDataState(): Promise<Response<LegacyDataState>> {
    return { status: 200, header: "Legacy data", message: { present: false, summary: null, migrated: null } };
  }

  async migrateLegacyData(): Promise<Response<MigrationResult>> {
    return { status: 500, header: "Nothing to migrate in demo mode", message: null as unknown as MigrationResult };
  }

  async removeLegacyData(): Promise<Response<{ archivePath: string }>> {
    return { status: 500, header: "Nothing to remove in demo mode", message: null as unknown as { archivePath: string } };
  }

  async getAppVersion(): Promise<string> {
    return __APP_VERSION__;
  }

  async checkForUpdates(): Promise<UpdateCheckResult> {
    return { updateAvailable: false, currentVersion: __APP_VERSION__ };
  }

  async installUpdate(): Promise<void> {
    throw new Error("No update available");
  }

  async startShareReceiving(): Promise<Response<ShareReceiveInfo>> {
    return this.share.startReceiving();
  }

  async stopShareReceiving(): Promise<Response<null>> {
    return this.share.stopReceiving();
  }

  async startShareDiscovery(): Promise<Response<null>> {
    return this.share.startDiscovery();
  }

  async stopShareDiscovery(): Promise<Response<null>> {
    return this.share.stopDiscovery();
  }

  async sendShareData(peer: SharePeer, _code: string): Promise<Response<ShareSendResult>> {
    return this.share.sendData(peer);
  }

  async testShareConnection(peer: SharePeer, _code: string): Promise<Response<ShareSendResult>> {
    return this.share.testConnection(peer);
  }

  async respondShareOffer(offerId: string, decision: ShareDecision): Promise<Response<null>> {
    return this.share.respond(offerId, decision);
  }

  async restoreShareBackup(path: string): Promise<Response<null>> {
    return this.share.restore(path);
  }

  async listShareBackups(): Promise<Response<ShareBackup[]>> {
    return this.share.listBackups();
  }

  onShareEvent(callback: (event: ShareEvent) => void): Unsubscribe {
    return this.share.onEvent(callback);
  }
}
