import { Subject } from "rxjs";
import { KnownStoreKeys, type Expense, type Response } from "@/types/types";
import { createMockData } from "@/types/mockExpenses";
import type {
  ShareBackup,
  ShareDecision,
  ShareEvent,
  SharePeer,
  ShareReceiveInfo,
  ShareSendResult,
  ShareTransferSummary,
  Unsubscribe,
} from "./ExpenseTrackerService";

type Store = Record<string, unknown>;

type MockBackup = ShareBackup & { data: Store };

type PendingOffer = { fromName: string; data: Store; expiry: ReturnType<typeof setTimeout> };

const LOCAL_ONLY_KEYS = ["settings", "charts_layout"];
const MAP_KEYS = [
  "stocks",
  "grants",
  "rsu_vests",
  "rsu_settlements",
  "sales",
  "balance_snapshots",
  "ssdi_pay_periods",
  "budgets",
];
const ID_ARRAY_KEYS = ["custom_csv_definitions"];
const STRING_SET_KEYS = ["import_history"];

const DEVICE_NAME = "This computer (demo)";
const OFFER_SENDER = "Demo MacBook Air";
const PEERS: SharePeer[] = [
  { id: "demo-macbook-air", name: OFFER_SENDER, addresses: ["10.0.0.42"], port: 0 },
  { id: "demo-desktop", name: "Demo Desktop", addresses: ["10.0.0.57"], port: 0 },
];
const DECLINING_PEER_ID = "demo-desktop";
const PEER_DELAYS_MS = [1200, 2600];
const OFFER_DELAY_MS = 5000;
const OFFER_EXPIRY_MS = 60000;
const TEST_DELAY_MS = 700;
const SEND_DELAY_MS = 2500;
const APPLY_DELAY_MS = 1500;
const NEW_EXPENSES = 25;
const DROPPED_FRACTION = 0.15;
const FILLED_GROUPS = 5;
const BACKUPS_TO_KEEP = 5;

const ok = <T>(message: T): Response<T> => ({ status: 200, header: "OK", message });
const fail = <T>(header: string, status = 500): Response<T> => ({ status, header, message: null });
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const clone = <T>(value: T): T => structuredClone(value);
const randomId = () => Math.random().toString(16).slice(2, 10);
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const withoutLocal = (data: Store): Store =>
  Object.fromEntries(Object.entries(data).filter(([key]) => !LOCAL_ONLY_KEYS.includes(key)));

const summarize = (data: Store): ShareTransferSummary => {
  const expenses = Object.values(asRecord(data[KnownStoreKeys.Expenses])) as Expense[];
  const dates = expenses.map((e) => e.date.slice(0, 10)).sort();
  const otherRecords = Object.entries(data)
    .filter(([key]) => key !== KnownStoreKeys.Expenses && !STRING_SET_KEYS.includes(key))
    .reduce((sum, [, value]) => {
      if (Array.isArray(value)) return sum + value.filter((v) => typeof v === "object").length;
      const values = Object.values(asRecord(value));
      return values.length > 0 && values.every((v) => v && typeof v === "object") ? sum + values.length : sum;
    }, 0);
  return {
    expenses: expenses.length,
    otherRecords,
    firstDate: dates[0] ?? null,
    lastDate: dates[dates.length - 1] ?? null,
    bytes: JSON.stringify(data).length,
  };
};

const buildIncoming = (current: Store): Store => {
  const theirs = withoutLocal(clone(current));
  const expenses = asRecord(theirs[KnownStoreKeys.Expenses]) as Record<string, Expense>;
  const ids = Object.keys(expenses);

  ids.filter((_, i) => i % Math.round(1 / DROPPED_FRACTION) === 0).forEach((id) => delete expenses[id]);
  ids
    .filter((id) => expenses[id] && !expenses[id].group)
    .slice(0, FILLED_GROUPS)
    .forEach((id) => (expenses[id] = { ...expenses[id], group: "Weekend Trip" }));

  const fresh = Object.values(asRecord(createMockData()[KnownStoreKeys.Expenses])) as Expense[];
  fresh
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, NEW_EXPENSES)
    .forEach((e) => (expenses[e.id] = e));

  theirs[KnownStoreKeys.Expenses] = expenses;
  return theirs;
};

const merge = (current: Store, incoming: Store): { next: Store; message: string } => {
  const next = clone(current);
  let added = 0;
  let skipped = 0;
  let filled = 0;
  let otherAdded = 0;

  for (const [key, theirs] of Object.entries(withoutLocal(incoming))) {
    const mine = next[key];
    if (mine === undefined) {
      next[key] = clone(theirs);
      continue;
    }
    if (key === KnownStoreKeys.Expenses) {
      const map = asRecord(mine) as Record<string, Expense>;
      for (const [id, expense] of Object.entries(asRecord(theirs) as Record<string, Expense>)) {
        const existing = map[id];
        if (!existing) {
          map[id] = expense;
          added++;
          continue;
        }
        skipped++;
        const fillTags = existing.tags.length === 0 && expense.tags.length > 0;
        const fillGroup = !existing.group?.trim() && !!expense.group?.trim();
        if (fillTags || fillGroup) {
          map[id] = {
            ...existing,
            ...(fillTags ? { tags: expense.tags } : {}),
            ...(fillGroup ? { group: expense.group } : {}),
          };
          filled++;
        }
      }
    } else if (MAP_KEYS.includes(key)) {
      const map = asRecord(mine);
      for (const [id, record] of Object.entries(asRecord(theirs))) {
        if (!(id in map)) {
          map[id] = record;
          otherAdded++;
        }
      }
    } else if (ID_ARRAY_KEYS.includes(key) && Array.isArray(mine) && Array.isArray(theirs)) {
      const ids = new Set(mine.map((r) => (r as { id?: string }).id));
      for (const record of theirs as { id?: string }[]) {
        if (record.id && !ids.has(record.id)) {
          mine.push(record);
          otherAdded++;
        }
      }
    } else if (STRING_SET_KEYS.includes(key) && Array.isArray(mine) && Array.isArray(theirs)) {
      next[key] = [...new Set([...mine, ...theirs])];
    }
  }

  const parts = [`Added ${plural(added, "expense", "expenses")}`, `skipped ${skipped} already here`];
  if (filled > 0) parts.push(`filled in tags/groups on ${filled}`);
  if (otherAdded > 0) parts.push(`added ${plural(otherAdded, "other record", "other records")}`);
  return { next, message: parts.join(", ") };
};

const replace = (current: Store, incoming: Store): Store => {
  const next = withoutLocal(clone(incoming));
  for (const key of LOCAL_ONLY_KEYS) {
    if (current[key] !== undefined) next[key] = current[key];
  }
  return next;
};

export class MockShareSimulator {
  private events$ = new Subject<ShareEvent>();
  private receiveTimers: ReturnType<typeof setTimeout>[] = [];
  private discoveryTimers: ReturnType<typeof setTimeout>[] = [];
  private pending = new Map<string, PendingOffer>();
  private backups: MockBackup[] = [];

  constructor(
    private getStore: () => Store,
    private setStore: (next: Store) => void,
  ) {}

  onEvent(callback: (event: ShareEvent) => void): Unsubscribe {
    const subscription = this.events$.subscribe(callback);
    return () => subscription.unsubscribe();
  }

  startReceiving(): Response<ShareReceiveInfo> {
    this.stopReceiving();
    this.receiveTimers.push(setTimeout(() => this.sendOffer(), OFFER_DELAY_MS));
    return ok({ code: String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0"), deviceName: DEVICE_NAME, port: 0 });
  }

  stopReceiving(): Response<null> {
    this.receiveTimers.forEach(clearTimeout);
    this.receiveTimers = [];
    this.pending.forEach((offer) => clearTimeout(offer.expiry));
    this.pending.clear();
    return ok(null);
  }

  startDiscovery(): Response<null> {
    this.stopDiscovery();
    this.discoveryTimers = PEERS.map((peer, i) =>
      setTimeout(() => this.events$.next({ type: "peerFound", peer }), PEER_DELAYS_MS[i]),
    );
    return ok(null);
  }

  stopDiscovery(): Response<null> {
    this.discoveryTimers.forEach(clearTimeout);
    this.discoveryTimers = [];
    return ok(null);
  }

  async testConnection(peer: SharePeer): Promise<Response<ShareSendResult>> {
    await delay(TEST_DELAY_MS);
    return ok({
      accepted: true,
      message: `Connected to ${peer.name} — code verified and the channel is encrypted`,
    });
  }

  async sendData(peer: SharePeer): Promise<Response<ShareSendResult>> {
    await delay(SEND_DELAY_MS);
    if (peer.id === DECLINING_PEER_ID) {
      return ok({ accepted: false, message: `${peer.name} declined` });
    }
    const { message } = merge(buildIncoming(this.getStore()), withoutLocal(this.getStore()));
    return ok({ accepted: true, message: `${peer.name}: ${message}` });
  }

  respond(offerId: string, decision: ShareDecision): Response<null> {
    const offer = this.pending.get(offerId);
    if (!offer) return fail("This offer has expired");
    clearTimeout(offer.expiry);
    this.pending.delete(offerId);
    if (decision !== "decline") {
      setTimeout(() => this.apply(offerId, offer, decision), APPLY_DELAY_MS);
    }
    return ok(null);
  }

  listBackups(): Response<ShareBackup[]> {
    return ok([...this.backups].reverse().map(({ data: _data, ...entry }) => entry));
  }

  restore(path: string): Response<null> {
    const backup = this.backups.find((b) => b.path === path);
    if (!backup) return fail("That backup no longer exists");
    const current = this.getStore();
    this.backup(current, "restore", null);
    this.setStore(replace(current, backup.data));
    this.events$.next({ type: "backupsChanged" });
    return ok(null);
  }

  private sendOffer() {
    const offerId = randomId();
    const data = buildIncoming(this.getStore());
    const expiry = setTimeout(() => {
      this.pending.delete(offerId);
      this.events$.next({ type: "offerExpired", offerId });
    }, OFFER_EXPIRY_MS);
    this.pending.set(offerId, { fromName: OFFER_SENDER, data, expiry });
    this.events$.next({
      type: "offer",
      offerId,
      fromName: OFFER_SENDER,
      summary: summarize(data),
      profileId: "demo",
      profileName: "Demo",
    });
  }

  private apply(offerId: string, offer: PendingOffer, decision: Exclude<ShareDecision, "decline">) {
    if (decision === "save") {
      const count = Object.keys(asRecord(offer.data[KnownStoreKeys.Expenses])).length;
      const fileName = `Expense Tracker from ${offer.fromName} ${new Date().toISOString().slice(0, 10)}.json`;
      this.events$.next({
        type: "saved",
        offerId,
        fromName: offer.fromName,
        message: `Saved ${plural(count, "transaction", "transactions")} as ${fileName}`,
        path: `mock://downloads/${fileName}`,
      });
      return;
    }
    const current = this.getStore();
    const backupPath = this.backup(current, decision, offer.fromName);
    let next: Store;
    let message: string;
    if (decision === "merge") {
      ({ next, message } = merge(current, offer.data));
    } else {
      next = replace(current, offer.data);
      const count = Object.keys(asRecord(next[KnownStoreKeys.Expenses])).length;
      message = `Replaced all data — now ${plural(count, "expense", "expenses")}`;
    }
    this.setStore(next);
    this.events$.next({ type: "applied", offerId, fromName: offer.fromName, message, backupPath });
  }

  private backup(data: Store, reason: NonNullable<ShareBackup["reason"]>, fromName: string | null): string {
    const path = `mock://share-backups/${Date.now()}-${randomId()}`;
    this.backups.push({
      path,
      createdAt: new Date().toISOString(),
      reason,
      fromName,
      expenses: Object.keys(asRecord(data[KnownStoreKeys.Expenses])).length,
      data: clone(data),
    });
    this.backups = this.backups.slice(-BACKUPS_TO_KEEP);
    return path;
  }
}
