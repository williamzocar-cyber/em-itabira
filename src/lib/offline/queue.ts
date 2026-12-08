import { createStore, get, set, type UseStore } from "idb-keyval";
import { confirmPlace, saveRating, type Rating } from "@/lib/places/community";
import { createPlace, type PlaceDraft } from "@/lib/places/create";
import { isNetworkError } from "./store";

/**
 * Submissions made while offline wait here (IndexedDB) and are sent in order once
 * the connection is back (SPEC 8.5, 10): new places, confirmations, ratings.
 * Sending happens when the app opens and on the browser's "online" event.
 * (Background Sync is not used: the service worker cannot read the sign-in session.)
 */
export type QueuedItem =
  | {
      id: string;
      userId: string;
      createdAt: number;
      kind: "create_place";
      draft: PlaceDraft;
    }
  | {
      id: string;
      userId: string;
      createdAt: number;
      kind: "confirm";
      placeId: string;
      isStillValid: boolean;
    }
  | {
      id: string;
      userId: string;
      createdAt: number;
      kind: "rating";
      placeId: string;
      rating: Rating;
    };

type NewItem =
  | { kind: "create_place"; draft: PlaceDraft }
  | { kind: "confirm"; placeId: string; isStillValid: boolean }
  | { kind: "rating"; placeId: string; rating: Rating };

let store: UseStore | null = null;
const db = () => (store ??= createStore("em-itabira-queue", "items"));
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export const queueEvents = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export async function listQueue(): Promise<QueuedItem[]> {
  try {
    return (await get<QueuedItem[]>("queue", db())) ?? [];
  } catch {
    return [];
  }
}

async function saveQueue(items: QueuedItem[]) {
  await set("queue", items, db());
  notify();
}

export async function enqueue(userId: string, item: NewItem) {
  const items = await listQueue();
  await saveQueue([
    ...items,
    {
      ...item,
      id: crypto.randomUUID(),
      userId,
      createdAt: Date.now(),
    } as QueuedItem,
  ]);
}

async function send(item: QueuedItem) {
  switch (item.kind) {
    case "create_place":
      return createPlace(item.draft);
    case "confirm":
      return confirmPlace(item.placeId, item.isStillValid);
    case "rating":
      return saveRating(item.placeId, item.userId, item.rating);
  }
}

export interface SyncResult {
  sent: number;
  /** Items the server refused (e.g. daily limit): removed, with the error key. */
  refused: string[];
}

let running: Promise<SyncResult> | null = null;

/** Sends this user's waiting items, oldest first. Stops at the first network error. */
export function processQueue(userId: string): Promise<SyncResult> {
  running ??= (async () => {
    const result: SyncResult = { sent: 0, refused: [] };
    try {
      for (const item of await listQueue()) {
        if (item.userId !== userId) continue;
        try {
          await send(item);
          result.sent += 1;
        } catch (error) {
          const key =
            typeof error === "object" && error && "key" in error
              ? String(error.key)
              : "generic";
          if (key === "offline" || isNetworkError(error)) break; // still offline: retry later
          result.refused.push(key);
        }
        // Sent or refused: either way it leaves the queue.
        await saveQueue((await listQueue()).filter((i) => i.id !== item.id));
      }
    } finally {
      running = null;
    }
    return result;
  })();
  return running;
}
