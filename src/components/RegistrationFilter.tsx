import { useCopy } from "@/components/Locale";
import type { CalendarFilters } from "@/lib/calendar";

export function RegistrationFilter({
  filters,
  onChange,
}: {
  filters: Pick<CalendarFilters, "openOnly" | "includeClosed">;
  onChange: (patch: Pick<CalendarFilters, "openOnly" | "includeClosed">) => void;
}) {
  const { t } = useCopy();
  // Legacy URLs may set both switches. Their existing strict meaning wins.
  const value = filters.openOnly ? "known" : filters.includeClosed ? "all" : "available";
  return (
    <label className="registration-filter">
      {t("报名状态", "Registration")}
      <select
        aria-label={t("报名状态", "Registration")}
        value={value}
        onChange={(event) =>
          onChange({ openOnly: event.target.value === "known", includeClosed: event.target.value === "all" })
        }
      >
        <option value="available">{t("未截止及待核实（默认）", "Upcoming or unconfirmed")}</option>
        <option value="known">{t("报名截止未到（日期已知）", "Known upcoming dates")}</option>
        <option value="all">{t("全部，含已截止及已结束", "Include past events")}</option>
      </select>
    </label>
  );
}
