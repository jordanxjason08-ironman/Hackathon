import { useCopy } from "@/components/Locale";
import type { AgeGroup, EventFormat } from "@/lib/types";
import { AGE_GROUPS, SECTORS } from "@/lib/types";
import type { CalendarDeadlineKind, CalendarFilters, CalendarRegion } from "@/lib/calendar";
import { Icon } from "../Icon";
import { RegistrationFilter } from "../RegistrationFilter";

export function FilterSidebar({
  filters,
  countries,
  expanded,
  onQuery,
  onRegion,
  onFormat,
  onAge,
  onSector,
  onCountry,
  onDeadlineKind,
  onRegistration,
  onReset,
  onClose,
}: {
  filters: CalendarFilters;
  countries: string[];
  expanded: boolean;
  onQuery: (value: string) => void;
  onRegion: (value: CalendarRegion) => void;
  onFormat: (value: EventFormat) => void;
  onAge: (value: AgeGroup) => void;
  onSector: (value: string) => void;
  onCountry: (value: string) => void;
  onDeadlineKind: (value: CalendarDeadlineKind) => void;
  onRegistration: (patch: Pick<CalendarFilters, "openOnly" | "includeClosed">) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const { t } = useCopy();
  return (
    <aside
      id="event-filters"
      className={`filter-sidebar ${expanded ? "filters-expanded" : ""}`}
      aria-label={t("赛事筛选", "Event filters")}
    >
      <div className="filter-title">
        <h2>{t("筛选赛事", "Filter events")}</h2>
        <button className="text-button" type="button" onClick={onReset}>
          {t("全部重置", "Reset")}
        </button>
        <button
          className="icon-button mobile-filter-close"
          type="button"
          aria-label={t("关闭筛选", "Close filters")}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <label className="search-field">
        <span className="sr-only">{t("搜索赛事、主办方或主题", "Search events, hosts or topics")}</span>
        <Icon name="search" />
        <input
          type="search"
          maxLength={200}
          placeholder={t("搜索赛事或主题", "Search events or topics")}
          value={filters.query}
          onChange={(event) => onQuery(event.target.value)}
        />
      </label>
      <fieldset className="filter-group">
        <legend>{t("赛事地区", "Region")}</legend>
        <div className="filter-options">
          {(
            [
              ["all", "全部地区"],
              ["china", "国内赛事"],
              ["international", "国际赛事"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              className="filter-choice"
              type="button"
              aria-pressed={filters.region === value}
              onClick={() => onRegion(value)}
            >
              {t(label)}
              {filters.region === value ? <Icon name="check" /> : null}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="filter-group">
        <legend>
          {t("参赛形式", "Format")}
          <span>{t("可多选", "Select any")}</span>
        </legend>
        <div className="filter-options">
          {(
            [
              ["online", "线上参赛"],
              ["offline", "线下共创"],
              ["hybrid", "线上 + 线下"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              className="filter-choice"
              type="button"
              aria-pressed={filters.formats.includes(value)}
              onClick={() => onFormat(value)}
            >
              {t(label)}
              {filters.formats.includes(value) ? <Icon name="check" /> : null}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="filter-group">
        <legend>{t("截止类型", "Deadline type")}</legend>
        <div className="filter-options">
          {(
            [
              ["all", "报名及提交截止"],
              ["registration", "仅报名截止"],
              ["submission", "仅作品提交截止"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              className="filter-choice"
              type="button"
              aria-pressed={filters.deadlineKind === value}
              onClick={() => onDeadlineKind(value)}
            >
              {t(label)}
              {filters.deadlineKind === value ? <Icon name="check" /> : null}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="filter-group">
        <legend>
          {t("兴趣方向", "Topics")}
          <span>{t("命中任一项", "Match any")}</span>
        </legend>
        <div className="sector-options">
          <button
            className="sector-button"
            type="button"
            aria-pressed={!filters.sectors.length}
            onClick={() => onSector("")}
          >
            {t("全部", "All")}
          </button>
          {SECTORS.map((sector) => (
            <button
              key={sector}
              className="sector-button"
              type="button"
              aria-pressed={filters.sectors.includes(sector)}
              onClick={() => onSector(sector)}
            >
              {t(sector)}
            </button>
          ))}
        </div>
      </fieldset>
      <details className="advanced-filters">
        <summary>{t("国家与年龄筛选", "Country and age")}</summary>
        <label className="select-field">
          {t("国家 / 地区", "Country or region")}
          <select value={filters.country} onChange={(event) => onCountry(event.target.value)}>
            <option value="全部">{t("全部", "All")}</option>
            {countries.map((country) => (
              <option key={country} value={country}>
                {t(country)}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="filter-group">
          <legend>{t("年龄条件", "Age group")}</legend>
          <div className="age-options">
            {AGE_GROUPS.map((age) => (
              <label className="check-field" key={age}>
                <input type="checkbox" checked={filters.ages.includes(age)} onChange={() => onAge(age)} />
                {t(age === "未标明" ? "年龄未标明" : age)}
              </label>
            ))}
          </div>
        </fieldset>
      </details>
      <div className="filter-toggles">
        <RegistrationFilter filters={filters} onChange={onRegistration} />
      </div>
      <p className="filter-note">
        {t("报名和作品提交是两个阶段。", "Registration and submission have separate deadlines.")}
        <br />
        {t(
          "只有提交截止信息时，是否仍能报名请到官方核实。",
          "If only a submission date is listed, check registration with the organizer.",
        )}
      </p>
    </aside>
  );
}
