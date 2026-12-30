"use client";

import { RegistrationSummary } from "../registration/Registration";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  calendarReminder,
  compareFollowUps,
  isPending,
  nextCheck,
  phases,
  type Application,
  type CatalogEntry,
} from "@/lib/applications";
import { daysUntil, todayISO } from "@/lib/dates";
import { Icon } from "../Icon";
import { useCopy } from "../Locale";
import { FollowUpEditor } from "./FollowUpEditor";
import { useMemberAccess } from "../MemberAccess";
import { useChangeApplication, refreshApplications, useApplications } from "./storage";

function exportCheck(item: Application, en: boolean) {
  const content = calendarReminder(item, en);
  if (!content) return;
  const url = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "hackathon-" + item.id + ".ics";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function RegistrationRow({
  item,
  live,
  today,
  edit,
}: {
  item: Application;
  live?: CatalogEntry;
  today: string;
  edit: () => void;
}) {
  const { t, path, dayOf, en } = useCopy();
  const { listing, phase, expected } = item;
  const [broken, setBroken] = useState(false);
  const title = en ? listing.en : listing.zh;
  const check = nextCheck(item);
  const days = daysUntil(check, today);
  const relative =
    days === null
      ? ""
      : days < 0
        ? t("已过 " + -days + " 天", -days + "d overdue")
        : days === 0
          ? t("今天", "Today")
          : days === 1
            ? t("明天", "Tomorrow")
            : t(days + " 天后", "In " + days + " days");
  const source = listing.source;
  return (
    <li id={"entry-" + item.id} className="follow-row">
      <div className="follow-info">
        {live?.cover && !broken ? (
          <img
            src={(process.env.NEXT_PUBLIC_BASE_PATH || "") + live.cover}
            className="follow-cover"
            width="120"
            height="80"
            alt=""
            loading="lazy"
            onError={() => setBroken(true)}
          />
        ) : (
          <div className="follow-cover follow-placeholder">
            <Icon name="calendar" />
          </div>
        )}
        <div>
          <span className={"follow-status phase-" + phase}>{phases[phase][en ? 1 : 0]}</span>
          <h2>
            {live ? (
              <Link prefetch={false} href={path("/event/" + item.id)}>
                {title}
              </Link>
            ) : (
              title
            )}
          </h2>
          <div className="follow-meta">
            <span>
              {t("标记于 ", "Marked ")}
              <time dateTime={item.marked}>{dayOf(item.marked)}</time>
            </span>
            {!live && <span>{t("已从赛事目录下架", "Listing archived")}</span>}
            {source && (
              <a href={source} target="_blank" rel="noopener noreferrer">
                {t("查看官网", "Official site")} <Icon name="external" />
              </a>
            )}
          </div>
        </div>
      </div>
      <div className="follow-dates">
        {listing.result && (
          <p>
            {listing.finalists ? t("决赛名单公布", "Finalists announced") : t("官方结果日", "Official decision")}{" "}
            <strong>{dayOf(listing.result)}</strong>
          </p>
        )}
        {expected ? (
          <p>
            {t("个人预计", "Your estimate")} <strong>{dayOf(expected)}</strong>
          </p>
        ) : (
          check && !listing.result && <p>{t("尚未收录结果日", "Decision date unknown")}</p>
        )}
        {check && listing.screeningEnd && (
          <p>
            {t("初筛结束", "Screening ends")} <strong>{dayOf(listing.screeningEnd)}</strong>
          </p>
        )}
        {!check && !listing.result && !expected && <p>{t("无需再查收", "No further check-ins")}</p>}
        {check && (
          <p className={days !== null && days <= 0 ? "follow-due" : ""}>
            {item.checkOn || check !== (expected ?? listing.result) ? (
              <>
                {item.checkOn ? t("下次查看", "Next check") : t("建议查收", "Suggested check")}{" "}
                <strong>{dayOf(check)}</strong> · {relative}
              </>
            ) : days !== null && days < 0 ? (
              t("查收日", "Check-in") + " · " + relative
            ) : (
              t("建议" + relative + "查收", "Suggested check · " + relative)
            )}
          </p>
        )}
      </div>
      <div className="follow-tools">
        <button type="button" className="button button-secondary" onClick={edit}>
          {t("更新跟进", "Update")}
        </button>
        {check && days !== null && days >= 0 && (
          <button
            type="button"
            className="follow-download"
            onClick={() => exportCheck(item, en)}
            title={t("下载查收日历文件，导入系统日历后生效", "Download an .ics file to import into your calendar")}
          >
            <Icon name="calendar" />
            {t("存到日历", "Save to calendar")}
          </button>
        )}
      </div>
    </li>
  );
}

export function MyEvents({ catalog }: { catalog: CatalogEntry[] }) {
  const { t } = useCopy();
  const { owner, signIn, account } = useMemberAccess();
  if (owner) return <MemberEvents key={owner} catalog={catalog} />;
  return (
    <main id="main-content" className="discovery-wrap my-events">
      <div className="my-heading">
        <h1>{t("我的中心", "My events")}</h1>
      </div>
      <div className="follow-empty">
        <Icon name="calendar" />
        <h2>{t("登录后管理报名资料和跟进", "Sign in to manage your applications")}</h2>
        <p>{t("保存常用资料，记录已报名的赛事，跟进结果公布时间。资料和记录仅保存在当前浏览器。", "Save your details and track decision dates. Your data stays in this browser.")}</p>
        <button className="button button-primary" type="button" onClick={() => signIn()}>
          {t("登录或注册", "Sign in or register")}
        </button>
        {account && !account.enabled && <p role="status">{t("当前站点未开启登录。", "Sign-in is unavailable on this site.")}</p>}
      </div>
    </main>
  );
}

function MemberEvents({ catalog }: { catalog: CatalogEntry[] }) {
  const { t, en, path } = useCopy();
  const changeApplication = useChangeApplication();
  const snapshot = useApplications();
  const [filter, setFilter] = useState<"all" | "open" | "done">("all");
  const [today, setToday] = useState("");
  const [editing, setEditing] = useState<Application | null>(null);
  const [removed, setRemoved] = useState<Application | null>(null);
  const [notice, setNotice] = useState("");
  const [restoring, setRestoring] = useState(false);
  const byId = useMemo(() => new Map(catalog.map((item) => [item.id, item])), [catalog]);
  const items = useMemo(
    () =>
      (snapshot?.items ?? [])
        .map((item) => {
          const live = byId.get(item.id);
          if (!live) return item;
          // Live dates take precedence, including a date withdrawn by the organizer.
          const { cover: _cover, ...fields } = live;
          return { ...item, listing: { ...fields, source: live.source || item.listing.source } };
        })
        .sort(compareFollowUps),
    [byId, snapshot],
  );
  const open = items.filter((a) => isPending(a.phase));
  const visible = filter === "all" ? items : filter === "open" ? open : items.filter((a) => !isPending(a.phase));
  const due = open.filter((a) => {
    const check = nextCheck(a);
    return check && check <= today;
  }).length;
  const loaded = !!snapshot;
  useEffect(() => {
    const update = () => setToday(todayISO());
    update();
    const timer = window.setInterval(update, 60000);
    window.addEventListener("focus", update);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", update);
    };
  }, []);
  useEffect(() => {
    if (!loaded || !today || !/^#entry-[0-9a-f]{8}$/.test(location.hash)) return;
    document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: "nearest" });
  }, [loaded, today]);

  useEffect(() => {
    if (removed) document.querySelector(".follow-notice")?.scrollIntoView({ block: "nearest" });
  }, [removed]);

  async function undo() {
    if (!removed || restoring) return;
    setRestoring(true);
    const outcome = await changeApplication({ type: "restore", item: removed });
    setRestoring(false);
    if (outcome === "changed") return;
    if (outcome === "offline") {
      setNotice(t("无法核对登录状态，未恢复记录。请联网后重试。", "Could not verify your session. Reconnect and retry restoring the entry."));
      return;
    }
    if (outcome === "failed") {
      setNotice(t("恢复失败，请检查本机存储空间后重试。", "Could not restore. Check your storage and retry."));
      return;
    }
    setRemoved(null);
    setNotice(
      outcome === "exists"
        ? t("已有这场赛事的记录，已保留最新内容。", "An entry already exists. The newer record was kept.")
        : t("已恢复报名记录。", "Registration restored."),
    );
  }

  return (
    <main id="main-content" className="discovery-wrap my-events">
      <div className="my-heading">
        <h1>{t("我的中心", "My events")}</h1>
        <p>
          {t(
            "报名和结果由你手动更新，只保存在当前浏览器。清除本站数据会删除记录。",
            "Update your results here. Records stay in this browser until you clear site data.",
          )}
        </p>
      </div>
      <RegistrationSummary />
      <noscript>
        {t("请启用 JavaScript 查看本机记录。", "Enable JavaScript to view saved registrations.")}
      </noscript>
      {(!snapshot || !today) && <p role="status">{t("正在读取报名记录…", "Loading your registrations…")}</p>}
      {snapshot?.issue && (
        <div className="track-warning" role="alert">
          {snapshot.issue === "invalid"
            ? t(
                "部分记录格式异常，原记录已保留。请重新读取。",
                "Some entries could not be read. They are unchanged. Try reloading.",
              )
            : t(
                "无法安全读取报名记录。请检查网络、登录状态和浏览器存储权限后重试。",
                "Cannot read registrations. Check your connection, sign-in and site storage, then retry.",
              )}
          <button type="button" className="text-button" onClick={refreshApplications}>
            {t("重新读取", "Retry")}
          </button>
        </div>
      )}
      {notice && (
        <div role="status" className="follow-notice">
          {notice}
          {removed && (
            <button type="button" className="text-button" disabled={restoring} onClick={undo}>
              {t("撤销移除", "Undo")}
            </button>
          )}
        </div>
      )}
      {snapshot &&
        today &&
        (items.length ? (
          <>
            <div className="follow-filter" role="group" aria-label={t("按进度筛选", "Filter by status")}>
              {(
                [
                  ["all", t("全部报名", "All"), items.length],
                  ["open", t("待跟进", "Pending"), open.length],
                  ["done", t("已处理", "Resolved"), items.length - open.length],
                ] as const
              ).map(([id, label, n]) => (
                <button type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
                  {label} <span>{n}</span>
                </button>
              ))}
              {due > 0 && (
                <span className="follow-attention">{t(due + " 场到期可查", due + " due to check")}</span>
              )}
            </div>
            {visible.length ? (
              <ul className="follow-list">
                {visible.map((item) => (
                  <RegistrationRow
                    key={item.id}
                    item={item}
                    today={today}
                    live={byId.get(item.id)}
                    edit={() => {
                      setEditing(item);
                      setRemoved(null);
                      setNotice("");
                    }}
                  />
                ))}
              </ul>
            ) : (
              <p className="follow-none">
                {filter === "open"
                  ? t("没有待跟进的报名。", "No pending registrations.")
                  : t("还没有已处理的报名。", "No resolved registrations yet.")}
              </p>
            )}
            <p className="follow-foot">
              {t(
                "剩余天数按北京时间计算。没有结果日时，建议在初筛结束次日或标记报名 3 天后查收。结果以主办方通知为准。",
                "Countdowns use Beijing time. If no decision date is listed, check the day after screening or three days after marking the event. Confirm results with the organizer.",
              )}
            </p>
          </>
        ) : (
          !snapshot.issue && (
            <div className="follow-empty">
              <Icon name="calendar" />
              <h2>{t("还没有报名记录", "No registrations yet")}</h2>
              <p>
                {t(
                  "在赛事官网报名后，回到赛事详情点「我已报名」，就能在这里跟进结果。",
                  "Register on the organizer’s site, then return to the event and select “I’ve registered” to track it here.",
                )}
              </p>
              <Link className="button button-primary" href={path("/")}>
                {t("去发现赛事", "Discover events")}
                <Icon name="arrow" />
              </Link>
            </div>
          )
        ))}
      {editing && (
        <FollowUpEditor
          item={editing}
          onClose={() => setEditing(null)}
          onDone={(wasRemoved) => {
            setRemoved(wasRemoved ? editing : null);
            setNotice(
              wasRemoved
                ? t("已移除记录，官网报名不受影响。", "Record removed. Your official registration is unchanged.")
                : t("已更新跟进。", "Registration updated."),
            );
            setEditing(null);
          }}
        />
      )}
    </main>
  );
}
