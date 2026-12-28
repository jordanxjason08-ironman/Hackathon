"use client";

import { useSyncExternalStore } from "react";
import { isApplication, type Application, type FollowUp, type ListingSnapshot } from "@/lib/applications";
import { todayISO } from "@/lib/dates";

const DATABASE = "hackathon-applications";
const STORE = "applications";

type Snapshot = { items: Application[]; issue?: "unavailable" | "invalid" };
let snapshot: Snapshot | null = null;
let generation = 0;
const listeners = new Set<() => void>();
let channel: BroadcastChannel | undefined;

function transaction<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore, done: (result: T) => void) => void,
) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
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

export async function refreshApplications() {
  const current = ++generation;
  let next: Snapshot;
  try {
    const rows = await transaction<unknown[]>("readonly", (store, done) => {
      const read = store.getAll();
      read.onsuccess = () => done(read.result);
    });
    const items = rows.filter(isApplication);
    next = { items, issue: items.length !== rows.length ? "invalid" : undefined };
  } catch {
    next = { items: snapshot?.items ?? [], issue: "unavailable" };
  }
  if (current === generation) {
    snapshot = next;
    listeners.forEach((fn) => fn());
  }
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  if (listeners.size === 1) {
    window.addEventListener("focus", refreshApplications);
    window.addEventListener("pageshow", refreshApplications);
    try {
      channel = new BroadcastChannel(DATABASE);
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
      snapshot = null;
      generation++;
    }
  };
}

export function useApplications() {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => null,
  );
}

type Change =
  | { type: "add"; listing: ListingSnapshot }
  | { type: "edit"; item: Application; fields: FollowUp }
  | { type: "restore"; item: Application }
  | { type: "remove"; item: Application };

export type Outcome = "saved" | "exists" | "stale" | "failed";

// IndexedDB serializes read/write transactions across tabs. Check the old revision and
// apply the mutation inside that same transaction so a stale tab cannot erase newer work.
export async function changeApplication(change: Change): Promise<Outcome> {
  let outcome: Outcome;
  try {
    outcome = await transaction<Outcome>("readwrite", (store, done) => {
      const id = change.type === "add" ? change.listing.id : change.item.id;
      const read = store.get(id);
      read.onsuccess = () => {
        const previous: unknown = read.result;
        if (previous !== undefined && !isApplication(previous)) return done("failed");
        if ((change.type === "add" || change.type === "restore") && previous) return done("exists");
        if (change.type !== "add" && change.type !== "restore" && previous?.revision !== change.item.revision)
          return done("stale");
        if (change.type === "remove") {
          store.delete(id);
        } else {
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
          if (!isApplication(row)) return done("failed");
          store.put(row);
        }
        done("saved");
      };
    });
  } catch {
    return "failed";
  }
  if (outcome === "saved") channel?.postMessage("changed");
  await refreshApplications();
  return outcome;
}
