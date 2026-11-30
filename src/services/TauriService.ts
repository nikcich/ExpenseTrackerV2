import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open, save } from "@tauri-apps/plugin-dialog";
import { revealItemInDir as tauriRevealItemInDir } from "@tauri-apps/plugin-opener";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { API, type Expense, type PreviewResult, type Response } from "@/types/types";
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

export class TauriService implements ExpenseTrackerService {
  private pendingUpdate: Update | null = null;

  async getStoreValue<T>(key: string): Promise<Response<T>> {
    return await invoke<Response<T>>(API.GetJsonValue, { key });
  }

  async setStoreValue<T>(key: string, value: T): Promise<Response<null>> {
    return await invoke<Response<null>>(API.SetJsonValue, { key, value });
  }

  onStoreChanged(callback: (key: string) => void): Unsubscribe {
    let unlisten: (() => void) | undefined;
    listen<{ key: string }>("store-changed", (event) => {
      callback(event.payload.key);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }

  async addExpenseManual(expense: Expense): Promise<Response<null>> {
    return await invoke<Response<null>>(API.AddManualExpense, { expense });
  }

  async updateExpense(hash: string, expense: Expense): Promise<Response<null>> {
    return await invoke<Response<null>>(API.UpdateExpense, { hash, expense });
  }

  async updateBulkExpenses(
    hashes: string[],
    expenses: Expense[],
  ): Promise<Response<null>> {
    return await invoke<Response<null>>(API.UpdateBulkExpenses, {
      hashes,
      expenses,
    });
  }

  async removeExpense(hash: string): Promise<Response<null>> {
    return await invoke<Response<null>>(API.RemoveExpense, { hash });
  }

  async removeBulkExpenses(hashes: string[]): Promise<Response<null>> {
    return await invoke<Response<null>>(API.RemoveBulkExpenses, { hashes });
  }

  async restoreExpenses(expenses: Expense[]): Promise<Response<number>> {
    return await invoke<Response<number>>(API.RestoreExpenses, { expenses });
  }

  async openCsvFromPath(
    file: string,
    customDefinitionsJson?: string | null,
  ): Promise<Response<string[]>> {
    return await invoke<Response<string[]>>(API.OpenCSV, {
      file,
      customDefinitionsJson: customDefinitionsJson ?? undefined,
    });
  }

  async parseCsvFromPath(
    path: string,
    csvDefinitionKey: string,
    customDefinitionsJson?: string | null,
  ): Promise<Response<CsvParseResponse>> {
    return await invoke<Response<CsvParseResponse>>(API.ParseCSV, {
      path,
      csvDefinitionKey,
      customDefinitionsJson: customDefinitionsJson ?? undefined,
    });
  }

  async saveCsvToPath(path: string, content: string): Promise<Response<string>> {
    return await invoke<Response<string>>(API.SaveCSV, { path, content });
  }

  async saveBinaryToPath(path: string, bytes: number[]): Promise<Response<string>> {
    return await invoke<Response<string>>(API.SaveBinary, { path, bytes });
  }

  async readTextFile(path: string): Promise<Response<string>> {
    return await invoke<Response<string>>(API.ReadTextFile, { path });
  }

  async readCsvPreview(path: string, rows: number): Promise<Response<string[][]>> {
    return await invoke<Response<string[][]>>(API.ReadCSVPreview, { path, rows });
  }

  async previewCsvParse(
    path: string,
    definitionJson: string,
  ): Promise<Response<PreviewResult[]>> {
    return await invoke<Response<PreviewResult[]>>(API.PreviewParseCSV, {
      path,
      definitionJson,
    });
  }

  async exportAllData(): Promise<Response<ExportAllDataResponse>> {
    return await invoke<Response<ExportAllDataResponse>>(API.ExportAllData);
  }

  async importAllData(
    data: Record<string, unknown>,
  ): Promise<Response<ImportAllDataResponse>> {
    return await invoke<Response<ImportAllDataResponse>>(API.ImportAllData, {
      data,
    });
  }

  async openFileDialog(
    options?: OpenFileDialogOptions,
  ): Promise<string | string[] | null> {
    return (await open(options)) as unknown as string | string[] | null;
  }

  async saveFileDialog(options?: SaveFileDialogOptions): Promise<string | null> {
    return (await save(options)) as string | null;
  }

  async revealItemInDir(path: string): Promise<void> {
    await tauriRevealItemInDir(path);
  }

  async getAppVersion(): Promise<string> {
    return await invoke<string>("plugin:app|version");
  }

  async checkForUpdates(): Promise<UpdateCheckResult> {
    const currentVersion = await this.getAppVersion();
    try {
      const update = await check();
      if (!update) {
        this.pendingUpdate = null;
        return { updateAvailable: false, currentVersion };
      }
      this.pendingUpdate = update;
      return {
        updateAvailable: true,
        currentVersion,
        latestVersion: update.version,
        body: update.body,
      };
    } catch {
      this.pendingUpdate = null;
      return { updateAvailable: false, currentVersion };
    }
  }

  async installUpdate(): Promise<void> {
    const update = this.pendingUpdate;
    if (!update) throw new Error("No update available");
    await update.downloadAndInstall();
    try {
      await relaunch();
    } catch {
      return;
    }
  }

  async startShareReceiving(): Promise<Response<ShareReceiveInfo>> {
    return await invoke<Response<ShareReceiveInfo>>(API.ShareStartReceiving);
  }

  async stopShareReceiving(): Promise<Response<null>> {
    return await invoke<Response<null>>(API.ShareStopReceiving);
  }

  async startShareDiscovery(): Promise<Response<null>> {
    return await invoke<Response<null>>(API.ShareStartDiscovery);
  }

  async stopShareDiscovery(): Promise<Response<null>> {
    return await invoke<Response<null>>(API.ShareStopDiscovery);
  }

  async sendShareData(peer: SharePeer, code: string): Promise<Response<ShareSendResult>> {
    return await invoke<Response<ShareSendResult>>(API.ShareSendData, { peer, code });
  }

  async testShareConnection(peer: SharePeer, code: string): Promise<Response<ShareSendResult>> {
    return await invoke<Response<ShareSendResult>>(API.ShareTestConnection, { peer, code });
  }

  async respondShareOffer(offerId: string, decision: ShareDecision): Promise<Response<null>> {
    return await invoke<Response<null>>(API.ShareRespondOffer, { offerId, decision });
  }

  async restoreShareBackup(path: string): Promise<Response<null>> {
    return await invoke<Response<null>>(API.ShareRestoreBackup, { path });
  }

  async listShareBackups(): Promise<Response<ShareBackup[]>> {
    return await invoke<Response<ShareBackup[]>>(API.ShareListBackups);
  }

  onShareEvent(callback: (event: ShareEvent) => void): Unsubscribe {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    listen<ShareEvent>("share-event", (event) => callback(event.payload)).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }
}
