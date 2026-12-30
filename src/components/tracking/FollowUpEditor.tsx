"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { type Application, type Phase, isPending, phases } from "@/lib/applications";
import { isCalendarDay } from "@/lib/calendar";
import { addDays, formatDay, todayISO } from "@/lib/dates";
import { Icon } from "../Icon";
import { useCopy } from "../Locale";
import { useChangeApplication } from "./storage";

export function FollowUpEditor({
  item,
  onClose,
  onDone,
}: {
  item: Application;
  onClose: () => void;
  onDone: (removed: boolean) => void;
}) {
  const { t, en } = useCopy();
  const changeApplication = useChangeApplication();
  const [phase, setPhase] = useState<Phase>(item.phase);
  const [expected, setExpected] = useState(item.expected ?? "");
  const [checkOn, setCheckOn] = useState(item.checkOn ?? "");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [badField, setBadField] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const lock = useRef(false);
  const { listing } = item;
  const title = en ? listing.en : listing.zh;
  const active = isPending(phase);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    setError("");
    setBadField("");
    if (!confirm) {
      for (const key of ["expected", "checkOn"]) {
        const input = event.currentTarget.elements.namedItem(key) as HTMLInputElement | null;
        if (input && (input.validity.badInput || (input.value && !isCalendarDay(input.value)))) {
          setBadField(key);
          setError(
            key === "expected"
              ? t(
                  "预计结果日不完整，请选一个有效日期或清空。",
                  "Choose a complete, valid expected date or clear the field.",
                )
              : t(
                  "下次查看日期不完整，请选一个有效日期或清空。",
                  "Choose a complete, valid check-in date or clear the field.",
                ),
          );
          input.focus();
          return;
        }
      }
    }
    lock.current = true;
    setBusy(true);
    const outcome = await changeApplication(
      confirm
        ? { type: "remove", item }
        : {
            type: "edit",
            item,
            fields: { phase, expected: expected || null, checkOn: (active && checkOn) || null },
          },
    );
    setBusy(false);
    lock.current = false;
    if (outcome === "changed") return;
    if (outcome === "offline") {
      setError(t("无法核对登录状态，修改未保存。输入已保留，请联网后重试。", "Could not verify your session. Edits are still here. Reconnect and retry."));
      return;
    }
    if (outcome === "saved") {
      dialog.current?.close();
      onDone(confirm);
      return;
    }
    setError(
      outcome === "stale"
        ? t(
            "另一页已更改或移除这条记录。本次未覆盖，输入仍保留，请关闭后查看最新记录。",
            "Another tab changed or removed this entry. Your edits are still here. Close to review the latest version.",
          )
        : t(
            "本次更改未保存，输入仍保留。请检查浏览器存储权限和可用空间后重试。",
            "Changes were not saved. Your edits are still here. Check storage access and free space, then retry.",
          ),
    );
  }

  const cancel = () => {
    if (busy) return;
    if (confirm) {
      setConfirm(false);
      setError("");
    } else {
      dialog.current?.close();
      onClose();
    }
  };
  return (
    <dialog
      ref={dialog}
      className="follow-dialog"
      aria-labelledby="follow-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        cancel();
      }}
    >
      <form onSubmit={submit} noValidate>
        <div className="follow-title">
          <h2 id="follow-dialog-title">
            {confirm ? t("移除报名记录？", "Remove registration?") : t("更新跟进", "Update registration")}
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label={t("关闭", "Close")}
            disabled={busy}
            onClick={cancel}
          >
            <Icon name="close" />
          </button>
        </div>
        <p className="follow-event">{title}</p>
        {confirm ? (
          <p>
            {t(
              "只移除本浏览器里的这条记录，不会取消官网报名。",
              "This only removes the record in this browser. Your official registration remains unchanged.",
            )}
          </p>
        ) : (
          <>
            <label>
              {t("报名状态", "Status")}
              <select disabled={busy} value={phase} onChange={(e) => setPhase(e.target.value as Phase)}>
                {Object.entries(phases).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label[en ? 1 : 0]}
                  </option>
                ))}
              </select>
            </label>
            {listing.result && (
              <p className="follow-help">
                {t(
                  "赛事公布的日期为 " + formatDay(listing.result) + "。个人日期单独保存。",
                  "Organizer date: " + listing.result + ". Your own date is saved separately.",
                )}
              </p>
            )}
            <label>
              {t("预计结果日（选填）", "Expected result (optional)")}
              <input
                disabled={busy}
                name="expected"
                type="date"
                value={expected}
                aria-invalid={badField === "expected"}
                onChange={(e) => {
                  setExpected(e.target.value);
                  setBadField("");
                  setError("");
                }}
              />
            </label>
            {active && (
              <>
                <label>
                  {t("下次查看（选填）", "Next check-in (optional)")}
                  <input
                    disabled={busy}
                    name="checkOn"
                    type="date"
                    value={checkOn}
                    aria-invalid={badField === "checkOn"}
                    onChange={(e) => {
                      setCheckOn(e.target.value);
                      setBadField("");
                      setError("");
                    }}
                  />
                </label>
                <div className="follow-quick">
                  {[1, 3, 7].map((d) => (
                    <button
                      disabled={busy}
                      type="button"
                      key={d}
                      onClick={() => setCheckOn(addDays(todayISO(), d))}
                    >
                      {d === 1 ? t("明天", "Tomorrow") : t(d + " 天后", "In " + d + " days")}
                    </button>
                  ))}
                  {checkOn && (
                    <button type="button" disabled={busy} onClick={() => setCheckOn("")}>
                      {t("恢复建议", "Use suggestion")}
                    </button>
                  )}
                </div>
                <p className="follow-help">
                  {t(
                    "留空时优先按预计结果日或官方日期提示。仅在本机显示，可另存到日历。",
                    "Leave blank to use the expected or official date when available. Check-ins appear here. Save one to your calendar for reminders.",
                  )}
                </p>
              </>
            )}
          </>
        )}
        {error && (
          <p className="track-warning" role="alert">
            {error}
          </p>
        )}
        <div className="follow-actions">
          {!confirm && (
            <button
              type="button"
              className="remove-follow"
              disabled={busy}
              onClick={() => {
                setConfirm(true);
                setError("");
              }}
            >
              {t("移除记录", "Remove")}
            </button>
          )}
          <button className="button button-secondary" type="button" disabled={busy} onClick={cancel}>
            {t("取消", "Cancel")}
          </button>
          <button key={String(confirm)} type="submit" className="button button-primary" disabled={busy}>
            {busy
              ? t("保存中…", "Saving…")
              : confirm
                ? t("确认移除", "Remove record")
                : t("保存更改", "Save changes")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
