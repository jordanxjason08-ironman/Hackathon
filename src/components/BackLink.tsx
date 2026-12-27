"use client";

import { useCopy } from "@/components/Locale";
import { useRouter } from "next/navigation";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
const RETURN_KEY = "sai-return";
const SCROLL_KEY = "sai-scroll";
const FROM_LIST_KEY = "sai-from-list";

function listPath() {
  const path = BASE && window.location.pathname.startsWith(BASE)
    ? window.location.pathname.slice(BASE.length) || "/"
    : window.location.pathname;
  return `${path}${window.location.search}`;
}

export function rememberList() {
  try { sessionStorage.setItem(RETURN_KEY, listPath()); } catch { /* URL navigation remains available. */ }
}

export function rememberPlace(eventId: string) {
  rememberList();
  try {
    sessionStorage.setItem(SCROLL_KEY, String(window.scrollY));
    sessionStorage.setItem(FROM_LIST_KEY, eventId);
  } catch { /* The detail link still opens when storage is unavailable. */ }
}

export function BackLink() {

  const { en, path } = useCopy();
  const router = useRouter();
  return (
    <a
      className="back"
      href={BASE + path("/")}
      onClick={(event) => {
        event.preventDefault();
        let saved: string | null = null, from: string | null = null;
        try { saved = sessionStorage.getItem(RETURN_KEY); from = sessionStorage.getItem(FROM_LIST_KEY); } catch {}
        const id = window.location.pathname.split("/").filter(Boolean).pop();
        if (saved?.split("?")[0] !== path("/")) saved = null;
        if (saved && from && from === id && window.history.length > 1) {
          try { sessionStorage.removeItem(FROM_LIST_KEY); } catch {}
          router.back();
          return;
        }
        if (saved) router.push(saved, { scroll: false });
        else router.push(path("/"), { scroll: false });
      }}
    >
      {en ? "Back to events" : "返回赛事"}
    </a>
  );
}
