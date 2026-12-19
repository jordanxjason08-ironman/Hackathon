import type { AgeGroup, EventFormat } from "@/lib/types";
import { AGE_GROUPS, SECTORS } from "@/lib/types";
import type { CalendarDeadlineKind, CalendarFilters, CalendarRegion } from "@/lib/calendar";
import { Icon } from "../Icon";
import { RegistrationFilter } from "../RegistrationFilter";

export function FilterSidebar({ filters, countries, expanded, onQuery, onRegion, onFormat, onAge, onSector, onCountry, onDeadlineKind, onRegistration, onReset, onClose }: {
  filters: CalendarFilters; countries: string[]; expanded: boolean;
  onQuery: (value: string) => void; onRegion: (value: CalendarRegion) => void;
  onFormat: (value: EventFormat) => void; onAge: (value: AgeGroup) => void;
  onSector: (value: string) => void; onCountry: (value: string) => void;
  onDeadlineKind: (value: CalendarDeadlineKind) => void;
  onRegistration: (patch: Pick<CalendarFilters, "openOnly" | "includeClosed">) => void; onReset: () => void;
  onClose: () => void;
}) {
  return (
    <aside id="event-filters" className={`filter-sidebar ${expanded ? "filters-expanded" : ""}`} aria-label="赛事筛选">
      <div className="filter-title"><h2>筛选赛事</h2><button className="text-button" type="button" onClick={onReset}>全部重置</button><button className="icon-button mobile-filter-close" type="button" aria-label="关闭筛选" onClick={onClose}><Icon name="close" /></button></div>
      <label className="search-field"><span className="sr-only">搜索赛事、主办方或主题</span><Icon name="search" /><input type="search" maxLength={200} placeholder="搜索赛事或主题" value={filters.query} onChange={event => onQuery(event.target.value)} /></label>
      <fieldset className="filter-group"><legend>赛事地区</legend><div className="filter-options">
        {([["all", "全部地区"], ["china", "国内赛事"], ["international", "国际赛事"]] as const).map(([value, label]) => <button key={value} className="filter-choice" type="button" aria-pressed={filters.region === value} onClick={() => onRegion(value)}>{label}{filters.region === value ? <Icon name="check" /> : null}</button>)}
      </div></fieldset>
      <fieldset className="filter-group"><legend>参赛形式 <span>可多选</span></legend><div className="filter-options">
        {([["online", "线上参赛"], ["offline", "线下共创"], ["hybrid", "线上 + 线下"]] as const).map(([value, label]) => <button key={value} className="filter-choice" type="button" aria-pressed={filters.formats.includes(value)} onClick={() => onFormat(value)}>{label}{filters.formats.includes(value) ? <Icon name="check" /> : null}</button>)}
      </div></fieldset>
      <fieldset className="filter-group"><legend>截止类型</legend><div className="filter-options">
        {([["all", "报名及提交截止"], ["registration", "仅报名截止"], ["submission", "仅作品提交截止"]] as const).map(([value, label]) => <button key={value} className="filter-choice" type="button" aria-pressed={filters.deadlineKind === value} onClick={() => onDeadlineKind(value)}>{label}{filters.deadlineKind === value ? <Icon name="check" /> : null}</button>)}
      </div></fieldset>
      <fieldset className="filter-group"><legend>兴趣方向 <span>命中任一项</span></legend><div className="sector-options"><button className="sector-button" type="button" aria-pressed={!filters.sectors.length} onClick={() => onSector("")}>全部</button>{SECTORS.map(sector => <button key={sector} className="sector-button" type="button" aria-pressed={filters.sectors.includes(sector)} onClick={() => onSector(sector)}>{sector}</button>)}</div></fieldset>
      <details className="advanced-filters"><summary>国家与年龄筛选</summary>
        <label className="select-field">国家 / 地区<select value={filters.country} onChange={event => onCountry(event.target.value)}><option value="全部">全部</option>{countries.map(country => <option key={country}>{country}</option>)}</select></label>
        <fieldset className="filter-group"><legend>年龄条件</legend><div className="age-options">{AGE_GROUPS.map(age => <label className="check-field" key={age}><input type="checkbox" checked={filters.ages.includes(age)} onChange={() => onAge(age)} />{age === "未标明" ? "年龄未标明" : age}</label>)}</div></fieldset>
      </details>
      <div className="filter-toggles"><RegistrationFilter filters={filters} onChange={onRegistration} /></div>
      <p className="filter-note">报名和作品提交是两个阶段。<br />只有提交截止信息时，是否仍能报名请到官方核实。</p>
    </aside>
  );
}
