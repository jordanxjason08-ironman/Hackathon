import { useCopy } from "@/components/Locale";
import { useMemo } from "react";
import type { EventItem } from "@/lib/types";
import { getDeadlineMeta, getMonthDays, isCalendarDay } from "@/lib/calendar";

export function MonthCalendar({
  month,
  today,
  events,
  selectedDay,
  selectedId,
  onDay,
  onEvent,
}: {
  month: string;
  today: string;
  events: EventItem[];
  selectedDay: string | null;
  selectedId: string | null;
  onDay: (day: string) => void;
  onEvent: (event: EventItem) => void;
}) {
  const { en, t, titleOf } = useCopy();
  const days = useMemo(() => getMonthDays(month), [month]);
  const byDate = useMemo(() => {
    const map = new Map<string, EventItem[]>();
    for (const event of events) {
      if (!isCalendarDay(event.deadline)) continue;
      const group = map.get(event.deadline);
      if (group) group.push(event);
      else map.set(event.deadline, [event]);
    }
    return map;
  }, [events]);
  return (
    <section className="calendar-shell" aria-label={en ? `Deadlines for ${month}` : `${month} 截止日期月历`}>
      <div className="calendar-weekdays" aria-hidden="true">
        {(en
          ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
          : ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
        ).map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="calendar-grid">
        {days.map((day) => {
          const entries = byDate.get(day.date) || [];
          return (
            <div
              className={`calendar-cell ${day.inMonth ? "" : "outside-month"} ${selectedDay === day.date ? "selected-day" : ""}`}
              key={day.date}
            >
              <button
                className={`calendar-day ${day.date === today ? "is-today" : ""}`}
                type="button"
                onClick={() => onDay(day.date)}
                disabled={!isCalendarDay(day.date)}
                aria-label={en ? `${day.date}, ${entries.length} deadlines` : `${day.date}，${entries.length} 场截止`}
                aria-pressed={selectedDay === day.date}
                aria-current={day.date === today ? "date" : undefined}
              >
                {Number(day.date.slice(8))}
              </button>
              <div className="calendar-entry-list">
                {entries.slice(0, 2).map((event) => {
                  const meta = getDeadlineMeta(event, today);
                  return (
                    <button
                      key={event.id}
                      className={`calendar-entry deadline-${meta.kind} ${selectedId === event.id ? "selected-entry" : ""}`}
                      type="button"
                      onClick={() => onEvent(event)}
                      title={`${titleOf(event)} · ${t(meta.label)}`}
                      aria-label={`${titleOf(event)}，${t(meta.label)}`}
                      data-event-id={event.id}
                    >
                      {titleOf(event)}
                    </button>
                  );
                })}
                {entries.length > 2 ? (
                  <button
                    className="calendar-more"
                    type="button"
                    onClick={() => onDay(day.date)}
                    aria-label={
                      en
                        ? `All ${entries.length} events on ${day.date}`
                        : `查看 ${day.date} 的全部 ${entries.length} 场赛事`
                    }
                  >
                    {en ? "+" : "另 "}
                    {entries.length - 2}
                    {en ? "" : " 场"}
                  </button>
                ) : null}
              </div>
              <div className="calendar-mobile-count" aria-hidden="true">
                {entries.slice(0, 3).map((event) => (
                  <i key={event.id} className={`deadline-${event.deadlineKind}`} />
                ))}
                {entries.length ? <span>{entries.length}</span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
