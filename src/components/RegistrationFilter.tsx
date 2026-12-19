import type { CalendarFilters } from "@/lib/calendar";

export function RegistrationFilter({ filters, onChange }: {
  filters: Pick<CalendarFilters, "openOnly" | "includeClosed">;
  onChange: (patch: Pick<CalendarFilters, "openOnly" | "includeClosed">) => void;
}) {
  // Legacy URLs may set both switches. Their existing strict meaning wins.
  const value = filters.openOnly ? "known" : filters.includeClosed ? "all" : "available";
  return <label className="registration-filter">报名状态<select aria-label="报名状态" value={value} onChange={event => onChange({ openOnly: event.target.value === "known", includeClosed: event.target.value === "all" })}>
    <option value="available">未截止及待核实（默认）</option>
    <option value="known">报名截止未到（日期已知）</option>
    <option value="all">全部，含已截止及已结束</option>
  </select></label>;
}
