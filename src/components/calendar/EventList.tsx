import type { EventItem } from "@/lib/types";
import { eventTitle, getDeadlineMeta } from "@/lib/calendar";
import { formatDay } from "@/lib/dates";
import { placeLine } from "@/lib/present";
import { Icon } from "../Icon";

export function EventList({ events, today, selectedId, onSelect, activeSectors = [] }: {
  events: EventItem[]; today: string; selectedId: string | null;
  onSelect: (event: EventItem) => void; activeSectors?: string[];
}) {
  return <div className="event-list">{events.map(event => {
    const meta = getDeadlineMeta(event, today);
    const sectors = [...event.sectors.filter(value => activeSectors.includes(value)), ...event.sectors.filter(value => !activeSectors.includes(value))].slice(0, 2);
    return <button key={event.id} className={`event-row ${event.id === selectedId ? "event-row-selected" : ""}`} type="button" onClick={() => onSelect(event)} aria-pressed={event.id === selectedId} data-event-id={event.id}>
      <span className={`event-dot deadline-${meta.kind}`} aria-hidden="true" />
      <span className="event-row-body"><strong>{eventTitle(event)}</strong><span className="event-row-meta">{meta.date ? `${formatDay(meta.date)} · ${meta.label}` : "截止待核实"} · {placeLine(event)} · {event.region === "china" ? "国内" : "国际"}{sectors.length ? ` · ${sectors.join(" / ")}` : ""}</span></span>
      {meta.date ? <span className={`event-row-status ${meta.status === "closed" ? "status-closed" : meta.daysLeft !== null && meta.daysLeft <= 7 ? "status-urgent" : ""}`}>{meta.statusLabel}</span> : null}<Icon name="right" />
    </button>;
  })}</div>;
}

export function Pagination({ current, count, size = 10, label, onChange }: { current: number; count: number; size?: number; label: string; onChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(count / size));
  const page = Math.min(Math.max(1, current), pages);
  if (pages <= 1) return null;
  return <nav className="pagination" aria-label={`${label}分页`}><button className="button button-secondary" type="button" disabled={page <= 1} onClick={() => onChange(page - 1)}>上一页</button><span>{page} / {pages}</span><button className="button button-secondary" type="button" disabled={page >= pages} onClick={() => onChange(page + 1)}>下一页</button></nav>;
}
