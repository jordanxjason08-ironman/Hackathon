"use client";

import { useCopy } from "@/components/Locale";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CalendarFilters } from "@/lib/calendar";
import { AGE_GROUPS, FORMATS, SECTORS, type EventFormat } from "@/lib/types";
import type { DiscoveryScope, DiscoveryTimeRange } from "@/lib/discovery";
import { Icon } from "../Icon";
import { RegistrationFilter } from "../RegistrationFilter";

const SCOPES = [
  ["all", "全部赛事"],
  ["china", "国内赛事"],
  ["international", "国际赛事"],
  ["global-online", "全球线上"],
] as const;

export function DiscoveryFilters({
  filters,
  countries,
  time,
  scope,
  onScope,
  onChange,
  onTime,
  onReset,
  freshness,
}: {
  filters: CalendarFilters;
  countries: string[];
  time: DiscoveryTimeRange;
  scope: DiscoveryScope;
  onScope: (scope: DiscoveryScope) => void;
  onChange: (patch: Partial<CalendarFilters>) => void;
  onTime: (time: DiscoveryTimeRange) => void;
  onReset: () => void;
  freshness?: ReactNode;
}) {
  const { en, t } = useCopy();
  const [expanded, setExpanded] = useState(false),
    [draft, setDraft] = useState(filters.query);
  const composing = useRef(false);
  useEffect(() => {
    if (!composing.current) setDraft(filters.query);
  }, [filters.query]);
  const toggle = <T extends string>(values: T[], value: T) =>
    values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
  const format =
    filters.formats.length === FORMATS.length ? "all" : filters.formats.length === 1 ? filters.formats[0] : "custom";
  const extras = [
    time !== "all",
    format !== "all",
    filters.openOnly || filters.includeClosed,
    filters.deadlineKind !== "all",
    filters.country !== "全部",
    filters.ages.length !== 3 ||
      !["大学", "成年人", "未标明"].every((age) => filters.ages.includes(age as (typeof filters.ages)[number])),
  ].filter(Boolean).length;
  return (
    <section className="discovery-head" aria-label={t("查找黑客松", "Find hackathons")}>
      <div className="heading-row">
        <div>
          <h1>{t("发现下一场黑客松", "Find your next hackathon")}</h1>
          <p>
            {t(
              "查找国内和全球线上黑客松，分别核对报名截止日和作品提交时间。",
              "Compare registration and submission deadlines for hackathons in China and worldwide.",
            )}
          </p>
        </div>
        <label className="search">
          <Icon name="search" />
          <span className="sr-only">{t("搜索赛事、主办方或主题", "Search events, hosts or topics")}</span>
          <input
            id="discovery-search"
            type="search"
            maxLength={200}
            placeholder={t("搜索赛事、主办方或主题", "Search events, hosts or topics")}
            value={draft}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={(event) => {
              composing.current = false;
              setDraft(event.currentTarget.value);
              onChange({ query: event.currentTarget.value });
            }}
            onChange={(event) => {
              setDraft(event.target.value);
              if (!composing.current && !(event.nativeEvent as InputEvent).isComposing)
                onChange({ query: event.target.value });
            }}
          />
        </label>
      </div>
      {freshness}
      <div className={`discovery-filters ${expanded ? "expanded" : ""}`}>
        <fieldset className="filter-line">
          <legend>
            {t("兴趣方向", "Topics")}
            <span>{t("可多选", "Select any")}</span>
          </legend>
          <div className="chips">
            <button
              className="chip"
              type="button"
              aria-pressed={!filters.sectors.length}
              onClick={() => onChange({ sectors: [] })}
            >
              {t("全部", "All")}
            </button>
            {SECTORS.map((tag) => (
              <button
                className="chip"
                type="button"
                key={tag}
                aria-pressed={filters.sectors.includes(tag)}
                onClick={() => onChange({ sectors: toggle(filters.sectors, tag) })}
              >
                {t(tag)}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="filter-line">
          <legend>{t("参赛范围", "Region")}</legend>
          <div className="chips">
            {SCOPES.map(([value, label]) => (
              <button
                key={value}
                className="chip"
                type="button"
                aria-pressed={scope === value}
                onClick={() => onScope(value)}
              >
                {t(label)}
              </button>
            ))}
          </div>
        </fieldset>
        <button
          className="filter-toggle"
          type="button"
          aria-expanded={expanded}
          aria-controls="discovery-extra-filters"
          onClick={() => setExpanded((value) => !value)}
        >
          <span>{t("日期与更多筛选", "Dates and filters")}</span>
          {extras ? (
            <span className="extra-count">
              {extras}
              {en ? "" : " 项"}
            </span>
          ) : null}
          <Icon name="filter" />
        </button>
        <div className="filter-bottom" id="discovery-extra-filters">
          <div className="compact-options">
            <label>
              {t("截止时间", "Due")}
              <select
                aria-label={t("截止时间", "Due")}
                value={time}
                onChange={(event) => onTime(event.target.value as DiscoveryTimeRange)}
              >
                <option value="all">{t("不限时间", "Any date")}</option>
                <option value="month">{t("本月截止", "This month")}</option>
                <option value="quarter">{t("近三月截止", "In 90 days")}</option>
                <option value="half">{t("近半年截止", "In 180 days")}</option>
                <option value="year">{t("近一年截止", "In 365 days")}</option>
                <option value="unknown">{t("截止待核实", "Unconfirmed")}</option>
              </select>
            </label>
            <label>
              {t("参赛形式", "Format")}
              <select
                aria-label={t("参赛形式", "Format")}
                value={format}
                onChange={(event) =>
                  onChange({ formats: event.target.value === "all" ? [...FORMATS] : [event.target.value as EventFormat] })
                }
              >
                <option value="all">{t("全部形式", "All formats")}</option>
                <option value="online">{t("线上", "Online")}</option>
                <option value="offline">{t("线下", "In person")}</option>
                <option value="hybrid">{t("线上 + 线下", "Hybrid")}</option>
                {format === "custom" ? (
                  <option value="custom" disabled>
                    {filters.formats.length ? t("自定义多选", "Multiple formats") : t("未选择形式", "No format")}
                  </option>
                ) : null}
              </select>
            </label>
            <RegistrationFilter filters={filters} onChange={onChange} />
            <details className="discovery-advanced">
              <summary>{t("更多筛选", "More filters")}</summary>
              <div>
                <label>
                  {t("截止类型", "Deadline type")}
                  <select
                    aria-label={t("截止类型", "Deadline type")}
                    value={filters.deadlineKind}
                    onChange={(event) =>
                      onChange({ deadlineKind: event.target.value as CalendarFilters["deadlineKind"] })
                    }
                  >
                    <option value="all">{t("报名与作品提交", "Both deadlines")}</option>
                    <option value="registration">{t("报名截止", "Registration deadline")}</option>
                    <option value="submission">{t("作品提交截止", "Submission deadline")}</option>
                  </select>
                </label>
                <label>
                  {t("国家 / 地区", "Country or region")}
                  <select
                    aria-label={t("国家 / 地区", "Country or region")}
                    value={filters.country}
                    onChange={(event) => onChange({ country: event.target.value })}
                  >
                    <option value="全部">{t("全部", "All")}</option>
                    {countries.map((country) => (
                      <option key={country} value={country}>
                        {t(country)}
                      </option>
                    ))}
                  </select>
                </label>
                <fieldset>
                  <legend>{t("年龄条件", "Age group")}</legend>
                  <div className="advanced-checks">
                    {AGE_GROUPS.map((age) => (
                      <label className="check-label" key={age}>
                        <input
                          type="checkbox"
                          checked={filters.ages.includes(age)}
                          onChange={() => onChange({ ages: toggle(filters.ages, age) })}
                        />
                        {t(age === "未标明" ? "年龄未标明" : age)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend>{t("参赛形式 · 可多选", "Formats (select any)")}</legend>
                  <div className="advanced-checks">
                    {FORMATS.map((value) => (
                      <label className="check-label" key={value}>
                        <input
                          type="checkbox"
                          checked={filters.formats.includes(value)}
                          onChange={() => onChange({ formats: toggle(filters.formats, value) })}
                        />
                        {t({ online: "线上", offline: "线下", hybrid: "线上 + 线下" }[value])}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <p>
                  {t(
                    "待核实或只有作品提交日期，不代表仍可报名。已知报名截止未过时，仍需向主办方核实资格与名额。",
                    "A submission date alone cannot tell you whether you can register. Check eligibility and remaining places with the organizer.",
                  )}
                </p>
              </div>
            </details>
          </div>
          <button className="reset" type="button" onClick={onReset}>
            {t("清除筛选", "Clear filters")}
          </button>
        </div>
      </div>
    </section>
  );
}
