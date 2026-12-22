// src/lib/draftDb.ts
import type { IndexStatus } from "../types";
import type { UploadState } from "./upload";
import type { ReplyQuote } from "./userTurn";

export interface PersistedPastedText {
  localId: string;
  text: string;
}

export interface PersistedAttachment {
  localId: string;
  fileId: string | null;
  name: string;
  mime: string;
  size: number;
  progress: number;
  state: UploadState;
  error?: string;
  indexStatus?: IndexStatus | null;
  processingDeadline?: number;
}

export type PersistedResearchMode = "off" | "search" | "dive";

export interface PersistedDraft {
  /**
   * Phase 4 — pilihan riset terpadu per draft. undefined berarti "ikut
   * global". "off" adalah override eksplisit yang WAJIB dipertahankan
   * (jangan di-drop seperti boolean lama).
   */
  researchMode?: PersistedResearchMode;
  /** @deprecated Phase 4 — hanya untuk migrasi draft lama. */
  deepResearch?: boolean;
  deepThink?: boolean;
  agentMode?: boolean;
  text: string;
  attachments: PersistedAttachment[];
  pastedTexts: PersistedPastedText[];
  reply?: ReplyQuote;
}

const DB_NAME = "renschat-drafts";
const DB_VERSION = 2;
const STORE_DRAFTS = "drafts";
const STORE_BLOBS = "blobs";
const STORE_INTENTS = "intents";

export interface PendingIntentAttachment {
  localId: string;
  fileId: string | null;
  name: string;
  mime: string;
  size: number;
}

export interface PendingIntent {
  requestId: string;
  userId: string;
  draftKey: string;
  phase?: "preparing" | "sending";
  sessionId?: string;
  text: string;
  attachments: PendingIntentAttachment[];
  reply?: { messageId: string; text: string };
  /** Phase 4 — mode riset efektif yang disnapshot saat submit. */
  researchMode?: PersistedResearchMode;
  /** @deprecated Phase 4 — hanya untuk intent lama. */
  deepResearch?: boolean;
  /** @deprecated Phase 4 — hanya untuk intent lama. */
  deepDive?: boolean;
  deepThink?: boolean;
  agentMode?: boolean;
  editOfMessageId?: string;
  createdAt: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB tidak tersedia"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        db.createObjectStore(STORE_DRAFTS);
      }
      if (!db.objectStoreNames.contains(STORE_BLOBS)) {
        db.createObjectStore(STORE_BLOBS);
      }
      if (!db.objectStoreNames.contains(STORE_INTENTS)) {
        db.createObjectStore(STORE_INTENTS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("Gagal membuka IndexedDB"));
  });
  return dbPromise;
}

function draftKey(userId: string, key: string): string {
  return `${userId}::${key}`;
}

function blobKey(userId: string, localId: string): string {
  return `${userId}::${localId}`;
}

function intentKey(userId: string, draftKey: string): string {
  return `${userId}::${draftKey}`;
}

export async function savePendingIntent(intent: PendingIntent): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_INTENTS, "readwrite");
  tx.objectStore(STORE_INTENTS).put(
    intent,
    intentKey(intent.userId, intent.draftKey),
  );
  await txDone(tx);
}

export async function loadPendingIntent(
  userId: string,
  draftKey: string,
): Promise<PendingIntent | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_INTENTS, "readonly");
  const req = tx.objectStore(STORE_INTENTS).get(intentKey(userId, draftKey));
  return new Promise((resolve, reject) => {
    req.onsuccess = () =>
      resolve((req.result as PendingIntent | undefined) ?? null);
    req.onerror = () =>
      reject(req.error ?? new Error("Gagal memuat intent"));
  });
}

export async function deletePendingIntent(
  userId: string,
  draftKey: string,
  requestId: string,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_INTENTS, "readwrite");
  const store = tx.objectStore(STORE_INTENTS);
  const key = intentKey(userId, draftKey);
  const req = store.get(key);
  req.onsuccess = () => {
    if (req.result?.requestId === requestId) store.delete(key);
  };
  await txDone(tx);
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () =>
      reject(tx.error ?? new Error("Transaksi IndexedDB gagal"));
    tx.onabort = () =>
      reject(tx.error ?? new Error("Transaksi IndexedDB dibatalkan"));
  });
}

export async function saveDraft(
  userId: string,
  key: string,
  draft: PersistedDraft,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_DRAFTS, "readwrite");
  tx.objectStore(STORE_DRAFTS).put(draft, draftKey(userId, key));
  await txDone(tx);
}

export async function loadDraft(
  userId: string,
  key: string,
): Promise<PersistedDraft | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_DRAFTS, "readonly");
  const req = tx.objectStore(STORE_DRAFTS).get(draftKey(userId, key));
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve((req.result as PersistedDraft) ?? null);
    req.onerror = () => reject(req.error ?? new Error("Gagal memuat draft"));
  });
}

export async function deleteDraft(userId: string, key: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_DRAFTS, "readwrite");
  tx.objectStore(STORE_DRAFTS).delete(draftKey(userId, key));
  await txDone(tx);
}

export async function moveDraft(
  userId: string,
  fromKey: string,
  toKey: string,
): Promise<void> {
  if (fromKey === toKey) return;
  const db = await openDb();
  const tx = db.transaction(STORE_DRAFTS, "readwrite");
  const store = tx.objectStore(STORE_DRAFTS);
  const req = store.get(draftKey(userId, fromKey));
  req.onsuccess = () => {
    const val = req.result as PersistedDraft | undefined;
    if (val) {
      store.put(val, draftKey(userId, toKey));
    }
    store.delete(draftKey(userId, fromKey));
  };
  await txDone(tx);
}

export async function listDrafts(
  userId: string,
): Promise<Array<[string, PersistedDraft]>> {
  const db = await openDb();
  const tx = db.transaction(STORE_DRAFTS, "readonly");
  const store = tx.objectStore(STORE_DRAFTS);
  const prefix = `${userId}::`;
  const out: Array<[string, PersistedDraft]> = [];
  return new Promise((resolve, reject) => {
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) {
        resolve(out);
        return;
      }
      const k = cursor.key as string;
      if (k.startsWith(prefix)) {
        out.push([k.substring(prefix.length), cursor.value as PersistedDraft]);
      }
      cursor.continue();
    };
    req.onerror = () => reject(req.error ?? new Error("Gagal membaca drafts"));
  });
}

export async function saveFileBlob(
  userId: string,
  localId: string,
  file: Blob,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, "readwrite");
  tx.objectStore(STORE_BLOBS).put(file, blobKey(userId, localId));
  await txDone(tx);
}

export async function loadFileBlob(
  userId: string,
  localId: string,
): Promise<Blob | null> {
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, "readonly");
  const req = tx.objectStore(STORE_BLOBS).get(blobKey(userId, localId));
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve((req.result as Blob) ?? null);
    req.onerror = () => reject(req.error ?? new Error("Gagal memuat file"));
  });
}

export async function deleteFileBlob(
  userId: string,
  localId: string,
): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_BLOBS, "readwrite");
  tx.objectStore(STORE_BLOBS).delete(blobKey(userId, localId));
  await txDone(tx);
}

export async function clearUser(userId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(
    [STORE_DRAFTS, STORE_BLOBS, STORE_INTENTS],
    "readwrite",
  );
  const prefix = `${userId}::`;
  const clearPrefix = (storeName: string): void => {
    const store = tx.objectStore(storeName);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      const k = cursor.key as string;
      if (k.startsWith(prefix)) cursor.delete();
      cursor.continue();
    };
  };
  clearPrefix(STORE_DRAFTS);
  clearPrefix(STORE_BLOBS);
  clearPrefix(STORE_INTENTS);
  await txDone(tx);
}
