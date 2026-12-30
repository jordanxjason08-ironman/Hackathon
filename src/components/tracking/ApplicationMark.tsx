"use client";
import { trackCalendarAction } from "@/components/VisitTracker";

import Link from "next/link";
import { useRef, useState } from "react";
import { listingSnapshot, nextCheck, phases } from "@/lib/applications";
import type { EventItem } from "@/lib/types";
import { Icon } from "../Icon";
import { useCopy } from "../Locale";
import { useMemberAccess } from "../MemberAccess";
import { useChangeApplication, refreshApplications, useApplications } from "./storage";

export function ApplicationMark({ event }: { event: EventItem }) {
  const { t, path, en, dayOf } = useCopy();
  const { owner, signIn } = useMemberAccess();
  const changeApplication = useChangeApplication();
  const data = useApplications();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const writing = useRef(false);
  const item = data?.items.find((row) => row.id === event.id);
  const check = item && nextCheck(item, listingSnapshot(event));
  async function mark(scope: string) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setFailed("");
    const result = await changeApplication({ type: "add", listing: listingSnapshot(event) }, scope);
    if (result === "saved") trackCalendarAction("follow");
    if (result === "offline") setFailed(t("无法核对登录状态，尚未添加跟进。请联网后重试。", "Could not verify your session. Reconnect and retry tracking this event."));
    if (result === "failed") setFailed(t("未能添加报名记录。请检查浏览器存储权限和剩余空间后重试。", "Check storage permissions and available space, then retry."));
    writing.current = false;
    setBusy(false);
  }

  if (data?.issue === "unavailable")
    return (
      <>
        <p className="track-warning" role="alert">
          {t(
            "无法安全读取报名记录，请检查网络、登录状态和存储权限后重试。官网报名不受影响。",
            "Check your connection, sign-in and site storage, then retry. You can still register on the official site.",
          )}
        </p>
        <button type="button" className="text-button" onClick={refreshApplications}>
          {t("重试", "Retry")}
        </button>
      </>
    );
  return (
    <>
      {item ? (
        <Link prefetch={false} className="button track-marked" href={path("/me") + "#entry-" + event.id}>
          <Icon name="check" />
          {item.phase === "pending" ? t("已报名", "Registered") : phases[item.phase][en ? 1 : 0]}
          <span>{t("查看跟进", "View status")}</span>
          <Icon name="right" />
        </Link>
      ) : (
        <button
          type="button"
          className="button button-secondary track-mark"
          disabled={busy || (!!owner && !data)}
          onClick={() => owner ? void mark(owner) : signIn(mark, event.id)}
          title={t(
            "完成官网报名后，登录并加入「我的中心」",
            "After registering on the official site, save this event on this browser",
          )}
        >
          <Icon name="check" />
          {busy ? t("正在保存…", "Saving…") : t("我已报名", "I’ve registered")}
        </button>
      )}
      {failed && !item && <p className="track-warning" role="alert">{failed}</p>}
      <span className="track-caption" role="status">
        {item
          ? check
            ? item.checkOn
              ? t(
                  "已存入「我的中心」，下次查看时间为 " + dayOf(check) + "。",
                  "Saved in My events. Next check: " + dayOf(check) + ".",
                )
              : t(
                  "已存入「我的中心」，建议 " + dayOf(check) + " 查收结果。",
                  "Saved in My events. Check for updates on " + dayOf(check) + ".",
                )
            : t("已存入本浏览器的「我的中心」。", "Saved in My events on this browser.")
          : !owner
            ? t("官网报名后，登录或注册即可跟进结果。", "Sign in or register to track your result after applying.")
            : t(
              "在官网完成报名后，点「我已报名」跟进结果。",
              "After signing up on the official site, select “I’ve registered” to track your application.",
            )}
      </span>
    </>
  );
}
