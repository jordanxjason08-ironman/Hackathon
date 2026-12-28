import { visitedBeforeThisPage } from "./VisitTracker";

const invitation = "calendar.signup.v1";

export function rememberAccount() {
  try {
    localStorage.setItem(invitation, "member");
  } catch {
    // Sign-in still works when browser storage is disabled.
  }
}

export function onGuestReturn(open: () => void) {
  try {
    const returning = visitedBeforeThisPage();
    // Pages such as /me do not send visit analytics.
    if (!returning) {
      localStorage.setItem("calendar.visited", "1");
      return;
    }
    if (localStorage.getItem(invitation)) return;
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav?.type === "back_forward") return;
    if (nav?.type !== "reload" && document.referrer && new URL(document.referrer).origin === location.origin)
      return;
    // Earlier versions only recorded a dismissed Star invitation after sign-in.
    for (let i = 0; i < localStorage.length; i++) {
      if (localStorage.key(i)?.startsWith("calendar.star.dismissed.")) {
        rememberAccount();
        return;
      }
    }
  } catch {
    return;
  }

  const controller = new AbortController();
  const { signal } = controller;
  function claim() {
    if (signal.aborted || document.hidden || document.querySelector("dialog[open]")) return;
    controller.abort();
    try {
      if (localStorage.getItem(invitation)) return;
      localStorage.setItem(invitation, "shown");
      open();
    } catch {
      // Do not repeat an invitation if we cannot remember its dismissal.
    }
  }
  function ready() {
    if (document.hidden || document.querySelector("dialog[open]")) return;
    if (navigator.locks) void navigator.locks.request(invitation, claim).catch(() => {});
    else claim();
  }
  document.addEventListener("visibilitychange", ready, { signal });
  document.addEventListener("close", ready, { capture: true, signal });
  ready();
  return () => controller.abort();
}
