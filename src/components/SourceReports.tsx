import { useCopy } from "./Locale";
import type { SourceReport } from "@/lib/types";

const messages: Record<string, string> = {
  CONNPASS_API_KEY_MISSING: "等待来源授权，暂未接入",
  CONNPASS_SYNC_PENDING: "等待首次来源同步，可先查看原站",
  CONNPASS_API_KEY_INVALID: "来源授权无效，需站点维护者检查",
  CONNPASS_ACCESS_DENIED: "来源拒绝接口访问，需站点维护者检查",
  CONNPASS_RATE_LIMITED: "来源请求已限流，请稍后更新或查看原站",
  CONNPASS_RESPONSE_INVALID: "来源返回的数据不完整，请稍后更新或查看原站",
  CONNPASS_STATE_INVALID: "来源缓存异常，需站点维护者检查",
  CONNPASS_UNAVAILABLE: "未取得来源数据，请稍后更新或查看原站",
  CONNPASS_RESULT_LIMIT: "仅取得部分赛事，更多赛事请查看原站",
  ETHGLOBAL_UNAVAILABLE: "官网与备用日历均未取得数据，请查看原站",
};

export function SourceReports({ report }: { report: SourceReport[] }) {
  const { en, t } = useCopy();
  const visible = report.filter((row) => row.kept > 0 || row.error !== undefined);
  if (!visible.length) return null;
  return (
    <details className="source-report">
      <summary>{en ? "Event sources · " + visible.length : "赛事来源 · " + visible.length + " 个来源"}</summary>
      <ul>
        {visible.map((row) => {
          const url =
            row.source === "connpass"
              ? "https://connpass.com/"
              : row.source === "ETHGlobal（Ethereal 日历）"
                ? "https://ethereal.news/calendar/"
                : row.source === "ETHGlobal"
                  ? "https://ethglobal.com/events"
                  : null;
          const error =
            row.error === undefined
              ? null
              : messages[row.error] ||
                (/HTTP 403/.test(row.error)
                  ? "来源拒绝访问，请稍后更新或查看原站"
                  : "此次未取得数据，请稍后更新或查看原站");
          return (
            <li key={row.source}>
              <span>
                {url ? (
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    {t(row.source)}
                  </a>
                ) : (
                  t(row.source)
                )}
              </span>
              <span className={error ? "source-unavailable" : undefined}>
                {en
                  ? [
                      row.kept + " events",
                      error
                        ? row.error === "CONNPASS_API_KEY_MISSING"
                          ? "Awaiting access"
                          : "Source unavailable or incomplete. Check the original site."
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : error
                    ? `${row.kept > 0 ? `${row.kept} 场 · ` : ""}${error}`
                    : `${row.kept} 场`}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
}
