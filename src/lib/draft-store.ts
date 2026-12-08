import { del, get, set } from "idb-keyval";

/**
 * Small wrapper around IndexedDB for unsent drafts (SPEC 8.5, 10).
 * Storage can be unavailable (private mode, blocked site data): every call
 * fails quietly and the app keeps working without a saved draft.
 */
export async function loadDraft<T>(key: string): Promise<T | undefined> {
  try {
    return await get<T>(key);
  } catch {
    return undefined;
  }
}

export async function saveDraft<T>(key: string, value: T): Promise<void> {
  try {
    await set(key, value);
  } catch {
    // Not critical.
  }
}

export async function clearDraft(key: string): Promise<void> {
  try {
    await del(key);
  } catch {
    // Not critical.
  }
}
