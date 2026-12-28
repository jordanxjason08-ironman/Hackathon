"use client";
import { createContext, useContext, useEffect, useState } from "react";
import type { Support } from "@/lib/registration";
type LocalEvent = { id: string; title: string };
const Context = createContext<(Support & { local?: LocalEvent[] }) | null>(null);
export const liveOrigin = "https://hackathon.51winwin.com";
let optIn = false;
export async function enableLocal() {
  optIn = true;
  const result = await localRequest({ action: "status" });
  if (!result?.local) {
    optIn = false;
    return false;
  }
  window.dispatchEvent(new Event("calendar-local"));
  return true;
}
export async function localRequest(input: Record<string, unknown>) {
  const live = window.location.origin === liveOrigin && optIn;
  if (!live && window.location.origin !== "http://127.0.0.1:4407") return null;
  try {
    const res = await fetch(live ? "http://127.0.0.1:4409/registration" : "http://127.0.0.1:4408/registration", {
      method: "POST",
      headers: { "X-Calendar": "forms-v1", "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(input.action === "status" ? 1500 : 16000),
      credentials: "omit",
      redirect: "error",
    });
    if (res.ok) return await res.json();
  } catch {
    /* no local companion */
  }
  return null;
}
export async function readSupport(): Promise<Support | null> {
  try {
    const res = await fetch("/api/registration-support", { cache: "no-store", signal: AbortSignal.timeout(5000) });
    if (res.ok) return await res.json();
  } catch {
    /* keep copy available */
  }
  return null;
}
export function RegistrationProvider({ children }: { children: React.ReactNode }) {
  const [state, set] = useState<Support | null>(null);
  useEffect(() => {
    let generation = 0;
    async function update() {
      if (document.hidden) return;
      const id = ++generation;
      const [support, desktop] = await Promise.all([readSupport(), localRequest({ action: "status" })]);
      const next = support && { ...support, local: desktop?.local };
      if (id === generation) set(next);
    }
    void update();
    const timer = setInterval(update, 60000);
    window.addEventListener("focus", update);
    window.addEventListener("calendar-local", update);
    return () => {
      generation++;
      clearInterval(timer);
      window.removeEventListener("focus", update);
      window.removeEventListener("calendar-local", update);
    };
  }, []);
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
export function useSupport() {
  return useContext(Context);
}
export function useMatch(id: string, url: string | null) {
  return useSupport()?.matches.find((m) => m.id === id && m.url === url);
}
