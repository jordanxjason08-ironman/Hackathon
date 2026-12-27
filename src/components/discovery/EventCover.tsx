"use client";

import { useCopy } from "@/components/Locale";
import { useState } from "react";
import type { EventItem } from "@/lib/types";
import { getEventCoverCandidates } from "@/lib/covers";

function DesignedCover({ event }: { event: EventItem }) {
  const { t, titleOf } = useCopy();
  const variant = parseInt(event.id.slice(-2), 16) % 4 || 0;
  const background = (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/weave-" + variant + ".webp";
  const title = titleOf(event).split(/[｜|]/)[0].trim() || titleOf(event);
  return (
    <div className="designed-cover" style={{ backgroundImage: "url(" + background + ")" }}>
      <strong>{title}</strong>
      <span>{t("本站设计", "Calendar artwork")}</span>
    </div>
  );
}

export function useCoverImage(event: EventItem, full: boolean, priority = false) {
  const { en, titleOf } = useCopy();
  const candidates = getEventCoverCandidates(event);
  const [failed, setFailed] = useState<string[]>([]);
  const cover = candidates.find((candidate) => !failed.includes(candidate.src));
  if (!cover) return { image: <DesignedCover event={event} />, cover: null, unavailable: candidates.length > 0 };
  const src = cover.src.startsWith("/") ? (process.env.NEXT_PUBLIC_BASE_PATH || "") + cover.src : cover.src;
  const tryNext = () => setFailed((previous) => (previous.includes(cover.src) ? previous : [...previous, cover.src]));
  // The initial HTTP request can finish before React attaches onError.
  const focus = ["高德开放平台", "FlagOS"].includes(cover.source)
    ? "right center"
    : cover.source === "魔搭"
      ? "center top"
      : undefined;
  const image = (
    <img
      key={src}
      className="event-cover-image"
      style={!full && focus ? { objectPosition: focus } : undefined}
      src={src}
      alt={full ? titleOf(event) + (en ? " poster" : "海报") : ""}
      width={640}
      height={400}
      loading={priority || full ? "eager" : "lazy"}
      decoding="async"
      referrerPolicy="no-referrer"
      ref={(node) => {
        if (node?.complete && !node.naturalWidth) tryNext();
      }}
      onError={tryNext}
    />
  );
  return { image, cover, unavailable: false };
}

export function EventCover({ event, priority = false }: { event: EventItem; priority?: boolean }) {
  const { t } = useCopy();
  const { image } = useCoverImage(event, false, priority);
  return (
    <div className="poster">
      {image}
      <span className="poster-label">{event.region === "china" ? t("国内赛事") : t("国际赛事")}</span>
      <div className="card-hover">
        <span>
          {t("查看详情", "View details")}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M4 12h15m-6-6 6 6-6 6" />
          </svg>
        </span>
      </div>
    </div>
  );
}
