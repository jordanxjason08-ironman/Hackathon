"use client";

import { useCallback, useSyncExternalStore } from "react";
import { isApplication, type Application, type FollowUp, type ListingSnapshot } from "@/lib/applications";
import { useMemberAccess } from "../MemberAccess";
import { isSealed, localPrivacy } from "@/lib/local-privacy";
import { todayISO } from "@/lib/dates";

const DATABASE = "hackathon-applications";
const STORE = "applications";

type Snapshot = { items: Application[]; issue?: "unavailable" | "invalid" };
let snapshot: Snapshot | null = null;
let generation = 0;
let activeOwner: string | null = null;
const listeners = new Set<() => void>();
let channel: BroadcastChannel | undefined;

function transaction<T>(
  owner: string,
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore, done: (result: T) => void) => void,
) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open(DATABASE + "." + owner, 1);
    let expired = false;
    const timer = window.setTimeout(() => {
      expired = true;
      reject(new Error("timeout"));
    }, 5000);
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error);
    };
    request.onupgradeneeded = () => {
      if (expired) {
        request.transaction?.abort();
        return;
      }
      request.result.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      const db = request.result;
      try {
        if (expired) return;
        const tx = db.transaction(STORE, mode);
        let result: T;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(tx.error ?? new Error("aborted"));
        work(tx.objectStore(STORE), (value) => {
          result = value;
        });
      } catch (error) {
        reject(error);
      } finally {
        // close() allows the active transaction to finish, but won't block future upgrades.
        db.close();
      }
    };
  });
}

type Privacy = Awaited<ReturnType<typeof localPrivacy>>;

async function unpack(box: Privacy, raw: unknown) {
  if (!isSealed(raw) || !("id" in raw) || typeof raw.id !== "string") throw Error("invalid record");
  const item = await box.open("event:" + raw.id, raw);
  if (!isApplication(item) || (await box.recordId(item.id)) !== raw.id) throw Error("wrong record");
  return item;
}

async function pack(box: Privacy, item: Application) {
  const id = await box.recordId(item.id);
  const stored = { id, ...(await box.seal("event:" + id, item)) };
  if (JSON.stringify(await unpack(box, stored)) !== JSON.stringify(item))
    throw Error("record verification failed");
  return stored;
}

async function migrate(owner: string, box: Privacy, item: Application) {
  const stored = await pack(box, item);
  // Do not hold an IndexedDB transaction across asynchronous crypto operations.
  // A failed insert or a changed source must leave the original row intact.
  return transaction<boolean>(owner, "readwrite", (store, done) => {
    const old = store.get(item.id);
    const next = store.get(stored.id);
    next.onsuccess = () => {
      if (next.result !== undefined || JSON.stringify(old.result) !== JSON.stringify(item))
        return done(false);
      store.add(stored);
      store.delete(item.id);
      done(true);
    };
  });
}

export async function refreshApplications() {
  const owner = activeOwner;
  if (!owner) return;
  const current = ++generation;
  let next: Snapshot;
  try {
    const rows = await transaction<unknown[]>(owner, "readonly", (store, done) => {
      const read = store.getAll();
      read.onsuccess = () => done(read.result);
    });
    const items: Application[] = [];
    if (rows.length) {
      const box = await localPrivacy(owner);
      for (const row of rows) {
        if (current !== generation || owner !== activeOwner) return;
        if (isApplication(row)) {
          if (await migrate(owner, box, row)) items.push(row);
          else if (current === generation) {
            const id = await box.recordId(row.id);
            const encrypted = await transaction<unknown>(owner, "readonly", (store, done) => {
              const read = store.get(id);
              read.onsuccess = () => done(read.result);
            });
            if (encrypted) items.push(await unpack(box, encrypted));
          }
        } else if (isSealed(row)) items.push(await unpack(box, row));
      }
    }
    next = { items, issue: items.length !== rows.length ? "invalid" : undefined };
  } catch {
    next = { items: [], issue: "unavailable" };
  }
  if (current === generation) {
    snapshot = next;
    listeners.forEach((fn) => fn());
  }
}

function subscribe(owner: string | null, fn: () => void) {
  if (!owner) return () => {};
  activeOwner = owner;
  listeners.add(fn);
  if (listeners.size === 1) {
    window.addEventListener("focus", refreshApplications);
    window.addEventListener("pageshow", refreshApplications);
    try {
      channel = new BroadcastChannel(DATABASE + "." + owner);
      channel.onmessage = refreshApplications;
    } catch {
      /* Focus still refreshes browsers without BroadcastChannel. */
    }
    void refreshApplications();
  }
  return () => {
    listeners.delete(fn);
    if (!listeners.size) {
      window.removeEventListener("focus", refreshApplications);
      window.removeEventListener("pageshow", refreshApplications);
      channel?.close();
      channel = undefined;
      activeOwner = null;
      snapshot = null;
      generation++;
    }
  };
}

export function useApplications() {
  const { owner } = useMemberAccess();
  return useSyncExternalStore(
    useCallback((fn: () => void) => subscribe(owner, fn), [owner]),
    () => (owner && owner === activeOwner ? snapshot : null),
    () => null,
  );
}

type Change =
  | { type: "add"; listing: ListingSnapshot }
  | { type: "edit"; item: Application; fields: FollowUp }
  | { type: "restore"; item: Application }
  | { type: "remove"; item: Application };

export type Outcome = "saved" | "exists" | "stale" | "failed" | "offline" | "changed";

export function useChangeApplication() {
  const { owner, verify } = useMemberAccess();
  return async (change: Change, expected = owner): Promise<Outcome> => {
    if (!expected) return "changed";
    const status = await verify(expected);
    if (status !== "ok") return status;
    return writeApplication(expected, change);
  };
}

async function writeApplication(owner: string, change: Change): Promise<Outcome> {
  let outcome: Outcome;
  try {
    const id = change.type === "add" ? change.listing.id : change.item.id;
    const box = await localPrivacy(owner);
    const key = await box.recordId(id);
    let previous: unknown;
    const create = change.type === "add" || change.type === "restore";
    if (!create) {
      previous = await transaction<unknown>(owner, "readonly", (store, done) => {
        const request = store.get(key);
        request.onsuccess = () => done(request.result);
      });
      if (!previous || (await unpack(box, previous)).revision !== change.item.revision) return "stale";
    }
    let stored;
    if (change.type !== "remove") {
      const row: Application = {
        ...(change.type === "add"
          ? {
              id,
              listing: change.listing,
              phase: "pending" as const,
              marked: todayISO(),
              expected: null,
              checkOn: null,
            }
          : change.type === "restore"
            ? change.item
            : { ...change.item, ...change.fields }),
        revision: crypto.getRandomValues(new Uint32Array(4)).join("-"),
      };
      if (!isApplication(row)) return "failed";
      stored = await pack(box, row);
    }
    const replacement = stored;
    outcome = await transaction<Outcome>(owner, "readwrite", (store, done) => {
      const legacy = store.get(id);
      const read = store.get(key);
      read.onsuccess = () => {
        if (legacy.result !== undefined) return done("stale");
        if (create && read.result !== undefined) return done("exists");
        if (JSON.stringify(previous) !== JSON.stringify(read.result)) return done("stale");
        if (replacement) store.put(replacement);
        else store.delete(key);
        done("saved");
      };
    });
  } catch {
    return "failed";
  }
  if (owner === activeOwner) {
    if (outcome === "saved") channel?.postMessage("changed");
    await refreshApplications();
  }
  return outcome;
}
