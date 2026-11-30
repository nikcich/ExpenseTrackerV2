import { API, KnownStoreKeys, type Expense, type PreviewResult, type Response } from "@/types/types";
import { authState$ } from "@/web/auth";
import type {
  CsvParseResponse,
  ExpenseTrackerService,
  ExportAllDataResponse,
  ImportAllDataResponse,
  OpenFileDialogOptions,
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

const baseName = (path: string) => path.split(/[\\/]/).pop() || "download";

const MIME_BY_EXTENSION: Record<string, string> = {
  csv: "text/csv",
  json: "application/json",
  pdf: "application/pdf",
};

const downloadBlob = (data: BlobPart, fileName: string) => {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  const blob = new Blob([data], { type: MIME_BY_EXTENSION[extension] ?? "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};

const pickFiles = (options?: OpenFileDialogOptions): Promise<File[]> =>
  new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = options?.multiple ?? false;
    const extensions = options?.filters?.flatMap((f) => f.extensions) ?? [];
    if (extensions.length > 0) input.accept = extensions.map((e) => `.${e}`).join(",");
    input.addEventListener("change", () => resolve(Array.from(input.files ?? [])));
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });

type Listener<T> = (payload: T) => void;

class EventHub {
  private source: EventSource | null = null;
  private opened = false;
  private store = new Set<Listener<string>>();
  private share = new Set<Listener<ShareEvent>>();

  subscribeStore(listener: Listener<string>): Unsubscribe {
    this.store.add(listener);
    this.ensureOpen();
    return () => {
      this.store.delete(listener);
      this.closeIfIdle();
    };
  }

  subscribeShare(listener: Listener<ShareEvent>): Unsubscribe {
    this.share.add(listener);
    this.ensureOpen();
    return () => {
      this.share.delete(listener);
      this.closeIfIdle();
    };
  }

  private ensureOpen() {
    if (this.source) return;
    const source = new EventSource("api/events", { withCredentials: true });
    this.source = source;

    source.addEventListener("open", () => {
      if (this.opened) {
        for (const key of Object.values(KnownStoreKeys)) this.store.forEach((l) => l(key));
      }
      this.opened = true;
    });
    source.addEventListener("store-changed", (e) => {
      const { key } = JSON.parse((e as MessageEvent<string>).data) as { key: string };
      this.store.forEach((l) => l(key));
    });
    source.addEventListener("share-event", (e) => {
      const event = JSON.parse((e as MessageEvent<string>).data) as ShareEvent;
      this.share.forEach((l) => l(event));
    });
    source.addEventListener("error", () => {
      void fetch("api/session", { credentials: "same-origin" })
        .then((r) => r.json())
        .then((info: { authRequired: boolean; authenticated: boolean }) => {
          if (info.authRequired && !info.authenticated) {
            this.close();
            authState$.next("login");
          }
        })
        .catch(() => undefined);
    });
  }

  private closeIfIdle() {
    if (this.store.size === 0 && this.share.size === 0) this.close();
  }

  private close() {
    this.source?.close();
    this.source = null;
    this.opened = false;
  }
}

export class HttpService implements ExpenseTrackerService {
  private events = new EventHub();

  private async invoke<T>(command: string, args?: Record<string, unknown>): Promise<Response<T>> {
    const res = await fetch(`api/invoke/${command}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(args ?? {}),
    });
    if (res.status === 401) {
      authState$.next("login");
      throw new Error("Your session expired. Sign in again.");
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? `Request failed (${res.status})`);
    }
    return (await res.json()) as Response<T>;
  }

  getStoreValue<T>(key: string) {
    return this.invoke<T>(API.GetJsonValue, { key });
  }

  setStoreValue<T>(key: string, value: T) {
    return this.invoke<null>(API.SetJsonValue, { key, value });
  }

  onStoreChanged(callback: (key: string) => void): Unsubscribe {
    return this.events.subscribeStore(callback);
  }

  addExpenseManual(expense: Expense) {
    return this.invoke<null>(API.AddManualExpense, { expense });
  }

  updateExpense(hash: string, expense: Expense) {
    return this.invoke<null>(API.UpdateExpense, { hash, expense });
  }

  updateBulkExpenses(hashes: string[], expenses: Expense[]) {
    return this.invoke<null>(API.UpdateBulkExpenses, { hashes, expenses });
  }

  removeExpense(hash: string) {
    return this.invoke<null>(API.RemoveExpense, { hash });
  }

  removeBulkExpenses(hashes: string[]) {
    return this.invoke<null>(API.RemoveBulkExpenses, { hashes });
  }

  restoreExpenses(expenses: Expense[]) {
    return this.invoke<number>(API.RestoreExpenses, { expenses });
  }

  openCsvFromPath(file: string, customDefinitionsJson?: string | null) {
    return this.invoke<string[]>(API.OpenCSV, { file, customDefinitionsJson: customDefinitionsJson ?? undefined });
  }

  parseCsvFromPath(path: string, csvDefinitionKey: string, customDefinitionsJson?: string | null) {
    return this.invoke<CsvParseResponse>(API.ParseCSV, {
      path,
      csvDefinitionKey,
      customDefinitionsJson: customDefinitionsJson ?? undefined,
    });
  }

  async saveCsvToPath(path: string, content: string): Promise<Response<string>> {
    downloadBlob(content, baseName(path));
    return { status: 200, header: "Downloaded", message: path };
  }

  async saveBinaryToPath(path: string, bytes: number[]): Promise<Response<string>> {
    downloadBlob(new Uint8Array(bytes), baseName(path));
    return { status: 200, header: "Downloaded", message: path };
  }

  readTextFile(path: string) {
    return this.invoke<string>(API.ReadTextFile, { path });
  }

  readCsvPreview(path: string, rows: number) {
    return this.invoke<string[][]>(API.ReadCSVPreview, { path, rows });
  }

  previewCsvParse(path: string, definitionJson: string) {
    return this.invoke<PreviewResult[]>(API.PreviewParseCSV, { path, definitionJson });
  }

  exportAllData() {
    return this.invoke<ExportAllDataResponse>(API.ExportAllData);
  }

  importAllData(data: Record<string, unknown>) {
    return this.invoke<ImportAllDataResponse>(API.ImportAllData, { data });
  }

  private async upload(file: File): Promise<string> {
    const res = await fetch(`api/upload?name=${encodeURIComponent(file.name)}`, {
      method: "POST",
      credentials: "same-origin",
      body: file,
    });
    if (res.status === 401) {
      authState$.next("login");
      throw new Error("Your session expired. Sign in again.");
    }
    if (!res.ok) throw new Error(`Couldn't upload ${file.name}`);
    return ((await res.json()) as { path: string }).path;
  }

  async openFileDialog(options?: OpenFileDialogOptions): Promise<string | string[] | null> {
    if (options?.directory) return null;
    const files = await pickFiles(options);
    if (files.length === 0) return null;
    const paths = await Promise.all(files.map((f) => this.upload(f)));
    return options?.multiple ? paths : paths[0];
  }

  async saveFileDialog(options?: SaveFileDialogOptions): Promise<string | null> {
    return baseName(options?.defaultPath ?? "download");
  }

  async revealItemInDir(): Promise<void> {
    return undefined;
  }

  async signOut(): Promise<void> {
    await fetch("api/logout", { method: "POST", credentials: "same-origin" });
    authState$.next("login");
  }

  async getAppVersion(): Promise<string> {
    const res = await fetch("api/version", { credentials: "same-origin" });
    return ((await res.json()) as { version: string }).version;
  }

  async checkForUpdates(): Promise<UpdateCheckResult> {
    return { updateAvailable: false, currentVersion: await this.getAppVersion() };
  }

  async installUpdate(): Promise<void> {
    throw new Error("The hosted app is updated by redeploying the container.");
  }

  startShareReceiving() {
    return this.invoke<ShareReceiveInfo>(API.ShareStartReceiving);
  }

  stopShareReceiving() {
    return this.invoke<null>(API.ShareStopReceiving);
  }

  startShareDiscovery() {
    return this.invoke<null>(API.ShareStartDiscovery);
  }

  stopShareDiscovery() {
    return this.invoke<null>(API.ShareStopDiscovery);
  }

  sendShareData(peer: SharePeer, code: string) {
    return this.invoke<ShareSendResult>(API.ShareSendData, { peer, code });
  }

  testShareConnection(peer: SharePeer, code: string) {
    return this.invoke<ShareSendResult>(API.ShareTestConnection, { peer, code });
  }

  respondShareOffer(offerId: string, decision: ShareDecision) {
    return this.invoke<null>(API.ShareRespondOffer, { offerId, decision });
  }

  restoreShareBackup(path: string) {
    return this.invoke<null>(API.ShareRestoreBackup, { path });
  }

  listShareBackups() {
    return this.invoke<ShareBackup[]>(API.ShareListBackups);
  }

  onShareEvent(callback: (event: ShareEvent) => void): Unsubscribe {
    return this.events.subscribeShare(callback);
  }
}

