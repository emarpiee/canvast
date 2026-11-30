// Every change of the person's data is a command's (ADR 0205): the stores' writes that only an action of the person's makes are told to
// the command guard (src/commands/guard.ts), which reports one made while no command runs. The browser's and the desktop's storage alike.
import { edited } from "../commands/guard";
import type { Storage } from "./store";

/** The writes, per store: what the person does (saving what was done, a camera, a picture for a card, is the app's own). */
const WRITES: Readonly<Record<string, readonly string[]>> = {
  workspace: ["createWorkspace", "createBoard", "createCanvas", "duplicateCanvas", "duplicateBoard", "moveCanvas", "moveBoard", "renameWorkspace", "setViewGround", "renameBoard", "renameCanvas", "deleteCanvas", "deleteBoard", "changeObjectTag", "removeAssetInstances", "forgetPlacedNames", "retargetAssetInstances", "saveBookmarks", "saveStyles"],
  catalog: ["renameAssets", "updateMeta", "updateMetaEach", "renameTag", "deleteTag", "createFolder", "renameFolder", "moveFolder", "deleteFolder", "hideFolder", "showFolder", "restoreMeta", "setLock", "markDeleted", "markDeletedEach"],
  backups: ["applyImport"],
  originals: ["put"],
};

/** A store whose writes tell the guard; every other member is the store's own. */
function guardStore<T extends object>(name: string, store: T, writes: readonly string[]): T {
  const own = new Set(writes);
  return new Proxy(store, {
    get(target, key) {
      const v = Reflect.get(target, key, target) as unknown;
      if (typeof v !== "function") return v;
      const fn = v as (...a: unknown[]) => unknown;
      return own.has(String(key)) ? (...a: unknown[]) => (edited(`${name}.${String(key)}`), fn.apply(target, a)) : fn.bind(target);
    },
    set: (target, key, value) => Reflect.set(target, key, value, target),
  });
}

/** The storage, its writes told to the command guard. */
export function guardStorage<S extends Storage>(storage: S): S {
  const stores = new Map(Object.entries(WRITES).map(([k, w]) => [k, guardStore(k, (storage as unknown as Record<string, object>)[k]!, w)]));
  return new Proxy(storage, {
    get(target, key) {
      const s = stores.get(String(key));
      if (s) return s;
      const v = Reflect.get(target, key, target) as unknown;
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
    set: (target, key, value) => Reflect.set(target, key, value, target),
  });
}
