"use client";

import { useState, type PointerEvent } from "react";
import type { TrendPoint } from "@/lib/analytics";

export function TrafficTrend({ points }: { points: TrendPoint[] }) {
  const [index, select] = useState(() => Math.max(0, points.findLastIndex(point => point.pv > 0)));
  const active = Math.min(index, points.length - 1);
  const current = points[active];
  if (!current) return null;
  const maximum = Math.max(...points.map(point => point.pv), 1);
  const scale = maximum < 4 ? maximum : Math.ceil(maximum / 4) * 4;
  const last = points.length - 1;
  const readout = current.period + "，访客 " + current.uv + "，浏览 " + current.pv;
  function inspect(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    select(Math.max(0, Math.min(last, Math.floor((event.clientX - left) * points.length / width))));
  }
  return (
    <section className="traffic-trend" aria-label="访问趋势">
      <header>
        <h2>访问趋势</h2>
        <span>{current.period}</span>
        <span className="traffic-legend"><i />访客 <strong>{current.uv}</strong><i />浏览 <strong>{current.pv}</strong></span>
      </header>
      <div className="traffic-plot"
        role="slider" tabIndex={0} aria-label="查看各时段的访客数和浏览量" aria-valuetext={readout}
        aria-valuemin={0} aria-valuemax={last} aria-valuenow={active}
        onKeyDown={event => {
          const next: Record<string, number> = { ArrowLeft: active - 1, ArrowRight: active + 1, ArrowDown: active - 1, ArrowUp: active + 1, Home: 0, End: last };
          if (!Object.hasOwn(next, event.key)) return;
          event.preventDefault();
          select(Math.max(0, Math.min(last, next[event.key])));
        }}
        onPointerMove={inspect} onPointerDown={inspect}>
        {Array.from({ length: Math.min(scale, 4) + 1 }, (_, i) => {
          const fraction = i / Math.min(scale, 4);
          return <span key={i} className="traffic-gridline" aria-hidden style={{ bottom: fraction * 100 + "%" }}><span>{fraction * scale}</span></span>;
        })}
        {points.map(({ uv, pv, label }, i) => (
          <span key={i} className="traffic-bucket" aria-hidden data-active={i === active}>
            <span style={{ height: uv * 100 / scale + "%" }} />
            <span style={{ height: pv * 100 / scale + "%" }} />
            {(i === last || (i % Math.ceil(points.length / 5) === 0 && last - i >= Math.ceil(points.length / 7))) && <small>{label}</small>}
          </span>
        ))}
      </div>
    </section>
  );
}
