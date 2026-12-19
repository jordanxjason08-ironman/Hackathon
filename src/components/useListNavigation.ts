"use client";

import { useEffect, useLayoutEffect } from "react";
import { rememberList } from "./BackLink";

export function useListNavigation(query: string) {
  useEffect(() => { rememberList(); }, [query]);
  useLayoutEffect(() => {
    let saved: string | null;
    try { saved = sessionStorage.getItem("sai-scroll"); } catch { return; }
    if (saved === null || !Number.isFinite(Number(saved))) return;
    const restore = () => window.scrollTo({ top: Number(saved), behavior: "instant" });
    restore();
    const timers = [50, 150, 320].map(ms => window.setTimeout(restore, ms));
    const clear = window.setTimeout(() => { try { sessionStorage.removeItem("sai-scroll"); } catch {} }, 400);
    return () => { timers.forEach(window.clearTimeout); window.clearTimeout(clear); };
  }, []);
}
