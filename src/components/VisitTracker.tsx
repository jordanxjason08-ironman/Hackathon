"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { isVisitPath, sourceDomain } from "@/lib/visit-paths";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

function randomId() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function storedId(store: Storage, key: string) {
  const current = store.getItem(key);
  if (current && /^[a-f0-9]{32}$/.test(current)) return current;
  const next = randomId();
  store.setItem(key, next);
  return next;
}

function send(body: string) {
  const url = `${BASE}/api/visit`;
  if (navigator.sendBeacon?.(url, new Blob([body], { type: "application/json" }))) return;
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => {});
}

// A side-panel selection has no route change. Do not count the default preview.
export function trackCalendarAction(action: import("@/lib/calendar-actions").CalendarAction | { event: string }) {
  try {
    // An impression has its own id for deduplication, never a browser or member id.
    let payload;
    if (action === "signupPrompt") {
      payload = { kind: action, eventId: randomId() };
    } else {
      const vid = storedId(localStorage, "hackathon-vid");
      payload = typeof action === "string"
        ? { kind: action, vid }
        : { kind: "view", vid, sid: storedId(sessionStorage, "hackathon-sid"), path: "/event/" + action.event, source: "internal" };
    }
    void fetch(BASE + "/api/visit", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload), referrerPolicy: "no-referrer", credentials: "omit", keepalive: true,
    }).catch(() => {});
  } catch {
    // Storage or tracking may be disabled. Never block the original action.
  }
}

function visitSource() {
  if (!document.referrer) return "direct";
  try {
    const url = new URL(document.referrer);
    if (!["http:", "https:"].includes(url.protocol)) return undefined;
    if (url.origin === window.location.origin) return "internal";
    return sourceDomain(url.hostname);
  } catch {
    return undefined;
  }
}

function VisitObserver() {
  const pathname = usePathname().replace(/^\/en(?=\/|$)/, "") || "/";
  const search = useSearchParams();
  const view = search.get("view");
  const home = view === "calendar" || view === "list" ? "/" + view : "/";
  const page = pathname === "/" ? home : pathname;
  const event = pathname === "/" && home === "/" ? search.get("event") : null;
  const modal = event && /^[a-f0-9]{8}$/.test(event) ? event : null;
  const path = modal ? "/event/" + modal : page;
  const previous = useRef<{ path: string; modal: boolean } | null>(null);

  useEffect(() => {
    if (!isVisitPath(path)) {
      previous.current = null;
      return;
    }
    let vid = "";
    let sid = "";
    try {
      vid = storedId(localStorage, "hackathon-vid");
      sid = storedId(sessionStorage, "hackathon-sid");
    } catch {
      return;
    }
    // Filter changes stay on one screen. Closing an overlay resumes the grid
    // without adding another page view. A direct link to that event counts once.
    const count = previous.current?.path !== path && !(previous.current?.modal && path === "/");
    previous.current = { path, modal: !!modal };
    let visibleSince: number | null = null;
    const reportStay = () => {
      if (visibleSince === null) return;
      const elapsed = performance.now() - visibleSince;
      // visibilitychange, pagehide and unmount may all end the same visible interval.
      visibleSince = null;
      if (elapsed < 500) return;
      send(JSON.stringify({ kind: "stay", vid, sid, path, ms: Math.round(elapsed) }));
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") visibleSince ??= performance.now();
      else reportStay();
    };

    if (count) fetch(`${BASE}/api/visit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "view", vid, sid, path, source: visitSource() }),
      referrerPolicy: "origin",
      keepalive: true,
    }).catch(() => {});

    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", reportStay);
    window.addEventListener("pageshow", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", reportStay);
      window.removeEventListener("pageshow", onVisibility);
      reportStay();
    };
  }, [path, modal]);

  return null;
}

export function VisitTracker() {
  return <Suspense fallback={null}><VisitObserver /></Suspense>;
}
