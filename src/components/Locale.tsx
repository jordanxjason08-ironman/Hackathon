"use client";

import { createContext, useContext } from "react";
import { english, englishPlace, englishTitle, localPath } from "@/lib/english";
import { eventTitle } from "@/lib/calendar";
import { formatDay } from "@/lib/dates";
import { placeLine } from "@/lib/present";

const Locale = createContext(false);

export function LocaleProvider({ en, children }: { en: boolean; children: React.ReactNode }) {
  return <Locale.Provider value={en}>{children}</Locale.Provider>;
}

export function useCopy() {
  const en = useContext(Locale);
  return {
    en,
    t: (zh: string, translation?: string) => (en ? (translation ?? english(zh)) : zh),
    titleOf: en ? englishTitle : eventTitle,
    place: en ? englishPlace : placeLine,
    dayOf: (date: string) => (en ? date : formatDay(date)),
    path: (url: string) => localPath(url, en),
  };
}
