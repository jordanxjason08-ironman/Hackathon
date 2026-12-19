import { shanghaiStamp } from "@/lib/dates";
import type { CacheFile } from "@/lib/types";

export function UpdateStatus({ cache }: { cache: CacheFile }) {
  const validTime = !!cache.updatedAt && Number.isFinite(Date.parse(cache.updatedAt));
  const pending = new Set(["CONNPASS_API_KEY_MISSING", "CONNPASS_SYNC_PENDING"]);
  const corrections = cache.report.filter(row => row.refreshedAt && Number.isFinite(Date.parse(row.refreshedAt)) && row.refreshedAt > (cache.updatedAt || ""));
  const partial = cache.report.some(row => row.error !== undefined && !pending.has(row.error));
  return <div className="data-freshness" aria-label="赛事数据更新时间">
    <p>{validTime ? <>上次赛事更新：<time dateTime={cache.updatedAt!}>{shanghaiStamp(cache.updatedAt!)}</time>（北京时间）</> : "尚未成功更新赛事"}</p>
    {corrections.map(row => <p key={row.source}>{row.source}单独更新于 <time dateTime={row.refreshedAt}>{shanghaiStamp(row.refreshedAt!)}</time>（北京时间）</p>)}
    {cache.automaticUpdates ? <p>每月1日和16日03:00自动更新 · 过期赛事每天清理</p> : null}
    {partial ? <p>部分来源尚未更新，具体情况见下方赛事来源。</p> : null}
  </div>;
}
