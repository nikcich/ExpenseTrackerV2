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
  LegacyDataState,
  MigrationResult,
  MigrationTarget,
  Profile,
  ProfilesResponse,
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

type SharedState = { pendingUpdate: Update | null };

export class TauriService implements ExpenseTrackerService {
  constructor(
    private profile: string | null = null,
    private shared: SharedState = { pendingUpdate: null },
  ) {}

  withProfile(profileId: string | null): ExpenseTrackerService {
    return new TauriService(profileId, this.shared);
  }

  private call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
    return invoke<T>("core_invoke", { command, args: args ?? {}, profile: this.profile });
  }

  async getStoreValue<T>(key: string): Promise<Response<T>> {
    return await this.call<Response<T>>(API.GetJsonValue, { key });
  }

  async setStoreValue<T>(key: string, value: T): Promise<Response<null>> {
    return await this.call<Response<null>>(API.SetJsonValue, { key, value });
  }

  onStoreChanged(callback: (key: string, profile?: string) => void): Unsubscribe {
    let unlisten: (() => void) | undefined;
    listen<{ key: string; profile?: string }>("store-changed", (event) => {
      const { key, profile } = event.payload;
      if (this.profile && profile && profile !== "*" && profile !== this.profile) return;
      callback(key, profile);
    }).then((fn) => {
      unlisten = fn;
    });
    return () => unlisten?.();
  }

  async addExpenseManual(expense: Expense): Promise<Response<null>> {
    return await this.call<Response<null>>(API.AddManualExpense, { expense });
  }

  async updateExpense(hash: string, expense: Expense): Promise<Response<null>> {
    return await this.call<Response<null>>(API.UpdateExpense, { hash, expense });
  }

  async updateBulkExpenses(
    hashes: string[],
    expenses: Expense[],
  ): Promise<Response<null>> {
    return await this.call<Response<null>>(API.UpdateBulkExpenses, {
      hashes,
      expenses,
    });
  }

  async removeExpense(hash: string): Promise<Response<null>> {
    return await this.call<Response<null>>(API.RemoveExpense, { hash });
  }

  async removeBulkExpenses(hashes: string[]): Promise<Response<null>> {
    return await this.call<Response<null>>(API.RemoveBulkExpenses, { hashes });
  }

  async restoreExpenses(expenses: Expense[]): Promise<Response<number>> {
    return await this.call<Response<number>>(API.RestoreExpenses, { expenses });
  }

  async openCsvFromPath(
    file: string,
    customDefinitionsJson?: string | null,
  ): Promise<Response<string[]>> {
    return await this.call<Response<string[]>>(API.OpenCSV, {
      file,
      customDefinitionsJson: customDefinitionsJson ?? undefined,
    });
  }

  async parseCsvFromPath(
    path: string,
    csvDefinitionKey: string,
    customDefinitionsJson?: string | null,
  ): Promise<Response<CsvParseResponse>> {
    return await this.call<Response<CsvParseResponse>>(API.ParseCSV, {
      path,
      csvDefinitionKey,
      customDefinitionsJson: customDefinitionsJson ?? undefined,
    });
  }

  async saveCsvToPath(path: string, content: string): Promise<Response<string>> {
    return await this.call<Response<string>>(API.SaveCSV, { path, content });
  }

  async saveBinaryToPath(path: string, bytes: number[]): Promise<Response<string>> {
    return await this.call<Response<string>>(API.SaveBinary, { path, bytes });
  }

  async readTextFile(path: string): Promise<Response<string>> {
    return await this.call<Response<string>>(API.ReadTextFile, { path });
  }

  async readCsvPreview(path: string, rows: number): Promise<Response<string[][]>> {
    return await this.call<Response<string[][]>>(API.ReadCSVPreview, { path, rows });
  }

  async previewCsvParse(
    path: string,
    definitionJson: string,
  ): Promise<Response<PreviewResult[]>> {
    return await this.call<Response<PreviewResult[]>>(API.PreviewParseCSV, {
      path,
      definitionJson,
    });
  }

  async exportAllData(): Promise<Response<ExportAllDataResponse>> {
    return await this.call<Response<ExportAllDataResponse>>(API.ExportAllData);
  }

  async importAllData(
    data: Record<string, unknown>,
  ): Promise<Response<ImportAllDataResponse>> {
    return await this.call<Response<ImportAllDataResponse>>(API.ImportAllData, {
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
        this.shared.pendingUpdate = null;
        return { updateAvailable: false, currentVersion };
      }
      this.shared.pendingUpdate = update;
      return {
        updateAvailable: true,
        currentVersion,
        latestVersion: update.version,
        body: update.body,
      };
    } catch {
      this.shared.pendingUpdate = null;
      return { updateAvailable: false, currentVersion };
    }
  }

  async installUpdate(): Promise<void> {
    const update = this.shared.pendingUpdate;
    if (!update) throw new Error("No update available");
    await update.downloadAndInstall();
    try {
      await relaunch();
    } catch {
      return;
    }
  }

  async listProfiles(): Promise<Response<ProfilesResponse>> {
    return await this.call<Response<ProfilesResponse>>(API.ProfilesList);
  }

  async createProfile(name: string): Promise<Response<Profile>> {
    return await this.call<Response<Profile>>(API.ProfileCreate, { name });
  }

  async renameProfile(id: string, name: string): Promise<Response<Profile>> {
    return await this.call<Response<Profile>>(API.ProfileRename, { id, name });
  }

  async deleteProfile(id: string): Promise<Response<{ backupPath?: string | null }>> {
    return await this.call<Response<{ backupPath?: string | null }>>(API.ProfileDelete, { id });
  }

  async getLegacyDataState(): Promise<Response<LegacyDataState>> {
    return await this.call<Response<LegacyDataState>>(API.LegacyDataState);
  }

  async migrateLegacyData(target: MigrationTarget): Promise<Response<MigrationResult>> {
    return await this.call<Response<MigrationResult>>(API.LegacyDataMigrate, {
      profileId: target.profileId,
      newProfileName: target.newProfileName,
    });
  }

  async removeLegacyData(): Promise<Response<{ archivePath: string }>> {
    return await this.call<Response<{ archivePath: string }>>(API.LegacyDataRemove);
  }

  async startShareReceiving(): Promise<Response<ShareReceiveInfo>> {
    return await this.call<Response<ShareReceiveInfo>>(API.ShareStartReceiving);
  }

  async stopShareReceiving(): Promise<Response<null>> {
    return await this.call<Response<null>>(API.ShareStopReceiving);
  }

  async startShareDiscovery(): Promise<Response<null>> {
    return await this.call<Response<null>>(API.ShareStartDiscovery);
  }

  async stopShareDiscovery(): Promise<Response<null>> {
    return await this.call<Response<null>>(API.ShareStopDiscovery);
  }

  async sendShareData(peer: SharePeer, code: string): Promise<Response<ShareSendResult>> {
    return await this.call<Response<ShareSendResult>>(API.ShareSendData, { peer, code });
  }

  async testShareConnection(peer: SharePeer, code: string): Promise<Response<ShareSendResult>> {
    return await this.call<Response<ShareSendResult>>(API.ShareTestConnection, { peer, code });
  }

  async respondShareOffer(offerId: string, decision: ShareDecision): Promise<Response<null>> {
    return await this.call<Response<null>>(API.ShareRespondOffer, { offerId, decision });
  }

  async restoreShareBackup(path: string): Promise<Response<null>> {
    return await this.call<Response<null>>(API.ShareRestoreBackup, { path });
  }

  async listShareBackups(): Promise<Response<ShareBackup[]>> {
    return await this.call<Response<ShareBackup[]>>(API.ShareListBackups);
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
