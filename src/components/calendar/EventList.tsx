import { useCopy } from "@/components/Locale";
import type { EventItem } from "@/lib/types";
import { getDeadlineMeta } from "@/lib/calendar";
import { Icon } from "../Icon";

export function EventList({
  events,
  today,
  selectedId,
  onSelect,
  activeSectors = [],
}: {
  events: EventItem[];
  today: string;
  selectedId: string | null;
  onSelect: (event: EventItem) => void;
  activeSectors?: string[];
}) {
  const { t, titleOf, dayOf, place } = useCopy();
  return (
    <div className="event-list">
      {events.map((event) => {
        const meta = getDeadlineMeta(event, today);
        const sectors = [
          ...event.sectors.filter((value) => activeSectors.includes(value)),
          ...event.sectors.filter((value) => !activeSectors.includes(value)),
        ].slice(0, 2);
        return (
          <button
            key={event.id}
            className={`event-row ${event.id === selectedId ? "event-row-selected" : ""}`}
            type="button"
            onClick={() => onSelect(event)}
            aria-pressed={event.id === selectedId}
            data-event-id={event.id}
          >
            <span className={`event-dot deadline-${meta.kind}`} aria-hidden="true" />
            <span className="event-row-body">
              <strong>{titleOf(event)}</strong>
              <span className="event-row-meta">
                {meta.date ? `${dayOf(meta.date)} · ${t(meta.label)}` : t("截止待核实", "Unconfirmed")} · {place(event)} ·{" "}
                {event.region === "china" ? t("国内", "China") : t("国际", "International")}
                {sectors.length ? ` · ${sectors.map((s) => t(s)).join(" / ")}` : ""}
              </span>
            </span>
            {meta.date ? (
              <span
                className={`event-row-status ${meta.status === "closed" ? "status-closed" : meta.daysLeft !== null && meta.daysLeft <= 7 ? "status-urgent" : ""}`}
              >
                {t(meta.statusLabel)}
              </span>
            ) : null}
            <Icon name="right" />
          </button>
        );
      })}
    </div>
  );
}

export function Pagination({
  current,
  count,
  size = 10,
  label,
  onChange,
}: {
  current: number;
  count: number;
  size?: number;
  label: string;
  onChange: (page: number) => void;
}) {
  const { en, t } = useCopy();
  const pages = Math.max(1, Math.ceil(count / size));
  const page = Math.min(Math.max(1, current), pages);
  if (pages <= 1) return null;
  return (
    <nav className="pagination" aria-label={en ? `${label} pages` : `${label}分页`}>
      <button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        {t("上一页", "Previous")}
      </button>
      <span>
        {page} / {pages}
      </span>
      <button
        className="button button-secondary"
        type="button"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      >
        {t("下一页", "Next")}
      </button>
    </nav>
  );
}
