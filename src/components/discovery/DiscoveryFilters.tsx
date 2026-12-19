"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CalendarFilters } from "@/lib/calendar";
import { AGE_GROUPS, FORMATS, SECTORS, type EventFormat } from "@/lib/types";
import type { DiscoveryScope, DiscoveryTimeRange } from "@/lib/discovery";
import { Icon } from "../Icon";
import { RegistrationFilter } from "../RegistrationFilter";

const SCOPES = [["all", "全部赛事"], ["china", "国内赛事"], ["international", "国际赛事"], ["global-online", "全球线上"]] as const;

export function DiscoveryFilters({ filters, countries, time, scope, onScope, onChange, onTime, onReset, freshness }: {
  filters: CalendarFilters; countries: string[]; time: DiscoveryTimeRange;
  scope: DiscoveryScope; onScope: (scope: DiscoveryScope) => void;
  onChange: (patch: Partial<CalendarFilters>) => void; onTime: (time: DiscoveryTimeRange) => void; onReset: () => void;
  freshness?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false), [draft, setDraft] = useState(filters.query);
  const composing = useRef(false);
  useEffect(() => { if (!composing.current) setDraft(filters.query); }, [filters.query]);
  const toggle = <T extends string,>(values: T[], value: T) => values.includes(value) ? values.filter(item => item !== value) : [...values, value];
  const format = filters.formats.length === FORMATS.length ? "all" : filters.formats.length === 1 ? filters.formats[0] : "custom";
  const extras = [time !== "all", format !== "all", filters.openOnly || filters.includeClosed, filters.deadlineKind !== "all", filters.country !== "全部", filters.ages.length !== 3 || !["大学", "成年人", "未标明"].every(age => filters.ages.includes(age as typeof filters.ages[number]))].filter(Boolean).length;
  return <section className="discovery-head" aria-label="查找黑客松">
    <div className="heading-row"><div><h1>发现下一场黑客松</h1><p>选感兴趣的方向，找到想投入的比赛。</p></div><label className="search"><Icon name="search" /><span className="sr-only">搜索赛事、主办方或主题</span><input id="discovery-search" type="search" maxLength={200} placeholder="搜索赛事、主办方或主题" value={draft} onCompositionStart={() => { composing.current = true; }} onCompositionEnd={event => { composing.current = false; setDraft(event.currentTarget.value); onChange({ query: event.currentTarget.value }); }} onChange={event => { setDraft(event.target.value); if (!composing.current && !(event.nativeEvent as InputEvent).isComposing) onChange({ query: event.target.value }); }} /></label></div>
    {freshness}
    <div className={`discovery-filters ${expanded ? "expanded" : ""}`}>
      <fieldset className="filter-line"><legend>兴趣方向<span>可多选</span></legend><div className="chips"><button className="chip" type="button" aria-pressed={!filters.sectors.length} onClick={() => onChange({ sectors: [] })}>全部</button>{SECTORS.map(tag => <button className="chip" type="button" key={tag} aria-pressed={filters.sectors.includes(tag)} onClick={() => onChange({ sectors: toggle(filters.sectors, tag) })}>{tag}</button>)}</div></fieldset>
      <fieldset className="filter-line"><legend>参赛范围</legend><div className="chips">{SCOPES.map(([value, label]) =>
        <button key={value} className="chip" type="button" aria-pressed={scope === value} onClick={() => onScope(value)}>{label}</button>
      )}</div></fieldset>
      <button className="filter-toggle" type="button" aria-expanded={expanded} aria-controls="discovery-extra-filters" onClick={() => setExpanded(value => !value)}><span>日期与更多筛选</span>{extras ? <span className="extra-count">{extras} 项</span> : null}<Icon name="filter" /></button>
      <div className="filter-bottom" id="discovery-extra-filters"><div className="compact-options">
        <label>截止时间<select aria-label="截止时间" value={time} onChange={event => onTime(event.target.value as DiscoveryTimeRange)}><option value="all">不限时间</option><option value="month">本月截止</option><option value="quarter">近三月截止</option><option value="half">近半年截止</option><option value="year">近一年截止</option><option value="unknown">截止待核实</option></select></label>
        <label>参赛形式<select aria-label="参赛形式" value={format} onChange={event => onChange({ formats: event.target.value === "all" ? [...FORMATS] : [event.target.value as EventFormat] })}><option value="all">全部形式</option><option value="online">线上</option><option value="offline">线下</option><option value="hybrid">线上 + 线下</option>{format === "custom" ? <option value="custom" disabled>{filters.formats.length ? "自定义多选" : "未选择形式"}</option> : null}</select></label>
        <RegistrationFilter filters={filters} onChange={onChange} />
        <details className="discovery-advanced"><summary>更多筛选</summary><div>
          <label>截止类型<select aria-label="截止类型" value={filters.deadlineKind} onChange={event => onChange({ deadlineKind: event.target.value as CalendarFilters["deadlineKind"] })}><option value="all">报名与作品提交</option><option value="registration">报名截止</option><option value="submission">作品提交截止</option></select></label>
          <label>国家 / 地区<select aria-label="国家 / 地区" value={filters.country} onChange={event => onChange({ country: event.target.value })}><option value="全部">全部</option>{countries.map(country => <option key={country}>{country}</option>)}</select></label>
          <fieldset><legend>年龄条件</legend><div className="advanced-checks">{AGE_GROUPS.map(age => <label className="check-label" key={age}><input type="checkbox" checked={filters.ages.includes(age)} onChange={() => onChange({ ages: toggle(filters.ages, age) })} />{age === "未标明" ? "年龄未标明" : age}</label>)}</div></fieldset>
          <fieldset><legend>参赛形式 · 可多选</legend><div className="advanced-checks">{FORMATS.map(value => <label className="check-label" key={value}><input type="checkbox" checked={filters.formats.includes(value)} onChange={() => onChange({ formats: toggle(filters.formats, value) })} />{{ online: "线上", offline: "线下", hybrid: "线上 + 线下" }[value]}</label>)}</div></fieldset>
          <p>待核实或只有作品提交日期，不代表仍可报名。已知报名截止未过时，仍需向主办方核实资格与名额。</p>
        </div></details>
      </div><button className="reset" type="button" onClick={onReset}>清除筛选</button></div>
    </div>
  </section>;
}
