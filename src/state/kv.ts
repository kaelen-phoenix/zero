import type { Store } from "./store.js";

/** A JSON value of the kv, or undefined when the key is missing, empty or does not hold JSON: a corrupt value never throws. */
export function readKvJson<T>(store: Pick<Store, "getKv">, key: string): T | undefined {
  try {
    const raw = store.getKv(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}
