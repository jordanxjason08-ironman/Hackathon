"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Account } from "./MemberForm";
import { useCopy } from "./Locale";

type View = "register" | "member" | "link" | "login" | "account" | "prompt" | "notice" | null;
const changeKey = "calendar.account.changed";

export async function readSession() {
  const response = await fetch("/api/account/github/session", {
    cache: "no-store",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw Error("session unavailable");
  return (await response.json()) as Account;
}

function ownerOf(account: Account | null) {
  if (!account?.login || !account.scope || !/^[\w-]{43}$/.test(account.scope)) return null;
  return account.expiresAt && account.expiresAt > Date.now() ? account.scope : null;
}

function useAccessState() {
  const { t } = useCopy();
  const [account, update] = useState<Account | null>(null);
  const [view, setView] = useState<View>(null);
  const [message, say] = useState("");
  const pending = useRef<{ resume: (owner: string) => void; eventId?: string } | null>(null);
  const current = useRef<Account | null>(null);
  const setAccount = useCallback((value: Account | null) => {
    current.current = value;
    update(value);
  }, []);
  const owner = ownerOf(account);

  function changed(value: Account) {
    setAccount(value);
    try {
      localStorage.setItem(changeKey, String(Date.now()));
    } catch {
      /* Recheck on focus even when storage is disabled. */
    }
  }

  function signIn(after?: (owner: string) => void, eventId?: string) {
    pending.current = after ? { resume: after, eventId } : null;
    if (account?.enabled) {
      setView(account.passwordEnabled ? "member" : "login");
    } else {
      say(
        t(
          "暂时无法登录，请刷新页面后重试。资料和跟进尚未保存。",
          "Sign-in is unavailable. Refresh and retry. Nothing was saved.",
        ),
      );
      setView("notice");
    }
  }

  function complete(value: Account) {
    const resume = pending.current?.resume;
    pending.current = null;
    changed(value);
    setView(null);
    const scope = ownerOf(value);
    if (scope) resume?.(scope);
  }

  // Only server-confirmed sessions may perform local writes. A stale tab must
  // never redirect a pending write to a different account.
  async function verify(expected: string) {
    const before = current.current;
    if (!expected || before?.scope !== expected) return "changed";
    try {
      const next = await readSession();
      if (current.current !== before) return "changed";
      if (ownerOf(next) === expected) return "ok";
      setAccount(next);
      say(
        t(
          "登录状态已变化，本次操作未保存。请确认账号后重试。",
          "Your session changed. Nothing was saved. Check your account and retry.",
        ),
      );
      setView("notice");
      return "changed";
    } catch {
      return "offline";
    }
  }

  useEffect(() => {
    let live = true;
    async function check() {
      const before = current.current;
      if (!before) return;
      try {
        const value = await readSession();
        if (
          live &&
          before === current.current &&
          (ownerOf(value) !== (before.scope ?? null) || value.login !== before.login)
        ) {
          pending.current = null;
          setView(null);
          setAccount(value);
        }
      } catch {
        /* Keep drafts on transient failure. Writes still require verification. */
      }
    }
    // Hide private UI immediately when another tab changes the session,
    // even if the follow-up request cannot reach the server.
    function lockAndRefresh() {
      const before = current.current;
      if (before?.login) {
        pending.current = null;
        setView(null);
        setAccount({
          enabled: before.enabled,
          passwordEnabled: before.passwordEnabled,
          login: null,
          starred: false,
          syncUntil: null,
        });
      }
      void check();
    }
    function storage(e: StorageEvent) {
      if (e.key === changeKey || e.key === null) lockAndRefresh();
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) lockAndRefresh();
    }
    window.addEventListener("storage", storage);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", restore);
    return () => {
      live = false;
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", restore);
    };
  }, [setAccount]);

  return {
    account,
    setAccount,
    changed,
    owner,
    view,
    setView,
    message,
    say,
    pending,
    signIn,
    complete,
    verify,
  };
}

const Access = createContext<ReturnType<typeof useAccessState> | null>(null);

export function MemberAccess({ children }: { children: ReactNode }) {
  const value = useAccessState();
  return <Access.Provider value={value}>{children}</Access.Provider>;
}

export function useMemberAccess() {
  const value = useContext(Access);
  if (!value) throw Error("Missing MemberAccess");
  return value;
}
