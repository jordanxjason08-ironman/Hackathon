"use client";
import { trackCalendarAction } from "@/components/VisitTracker";
import { useState, useRef } from "react";
import { useCopy } from "../Locale";
import { keys, labels, type Profile, type Field } from "@/lib/registration";
import { localRequest } from "./Support";

// Temporary handles stay within this tab. Reopening the sheet never restores selections.
const connections = new Map<string, { session: string; time: number }>();
type Scan = { ticket: string; fields: Field[]; host: string };
export function LocalFill({ target, profile }: { target: { id: string; url: string }; profile: Profile | null }) {
  const { en, t } = useCopy();
  const [session, updateSession] = useState(() => {
    const prior = connections.get(target.id);
    return prior && Date.now() - prior.time < 1200000 ? prior.session : "";
  });
  function setSession(value: string) {
    updateSession(value);
    if (value) connections.set(target.id, { session: value, time: Date.now() });
    else connections.delete(target.id);
  }
  const [scan, show] = useState<Scan | null>(null);
  const [selected, choose] = useState<Field[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, tell] = useState("");
  const lock = useRef(false);
  const names = (fields: Field[]) => fields.map((k) => (en ? labels[k] : k)).join(en ? ", " : "、");
  const available = scan?.fields.filter((k) => profile?.[k]) || [];
  const messages: Record<string, string> = {
    limit: t(
      "请先关闭不用的填表窗口，最多同时打开 3 个。",
      "Close an unused form window. Up to three can be open.",
    ),
    chrome: t("无法启动本机 Chrome，请用下方官方入口。", "Could not start Chrome. Open the official page below."),
    closed: t("填表窗口已关闭或连接已过期，请重新打开。", "Window closed or session expired. Open it again."),
    event: t("赛事入口有变化或已截止，请刷新详情。", "The event changed or closed. Refresh the details."),
    wait: t(
      "尚未进入安全表单页。请在 Chrome 中打开 HTTPS 报名表后重新识别。",
      "Open an HTTPS registration form in Chrome and scan again.",
    ),
    changed: t(
      "页面或选项已变化，请核对 Chrome 里的内容，再重新识别。",
      "The page or selection changed. Check Chrome and rescan.",
    ),
    fields: t("所选资料已变化，请重新识别并勾选。", "Scan and select fields again."),
  };
  async function act(action: "open" | "scan" | "fill") {
    if (action === "open") trackCalendarAction("apply");
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    tell("");
    const values =
      action === "fill"
        ? Object.fromEntries(selected.filter((k) => available.includes(k)).map((k) => [k, profile![k]]))
        : undefined;
    try {
      const result = await localRequest({
        action,
        id: target.id,
        url: target.url,
        session,
        host: scan?.host,
        ticket: scan?.ticket,
        values,
      });
      if (!result || result.error) {
        if (result?.error === "closed") setSession("");
        show(null);
        tell(
          messages[result?.error || ""] ||
            t(
              "本机连接中断，请核对 Chrome 窗口，或逐项复制下方资料。",
              "Connection lost. Check Chrome or copy values below.",
            ),
        );
        return;
      }
      if (action === "open") {
        setSession(result.session);
        return;
      }
      if (action === "scan") {
        const fields = keys.filter((k) => result.fields.includes(k));
        show({ host: result.host, ticket: result.ticket, fields });
        choose([]);
        if (!fields.length)
          tell(
            t(
              "未找到可填的空白项。请在 Chrome 里进入参赛者报名表，完成必要的登录或验证，再重新识别。",
              "No matching empty fields. Navigate to the participant form, complete sign-in if needed and rescan.",
            ),
          );
        else if (!fields.some((k) => profile?.[k]))
          tell(t("个人资料里没有相应内容，请先编辑资料。", "Add the matching details to your profile first."));
        return;
      }
      show(null);
      const ok = selected.filter((k) => result.filled.includes(k));
      const missed = selected.filter((k) => !ok.includes(k));
      tell(
        (ok.length ? t("已填入", "Filled ") + names(ok) + t("。", ". ") : "") +
          (missed.length ? t("请手动核对", "Check manually ") + names(missed) + t("。", ". ") : "") +
          t("请回 Chrome 核对，尚未提交。", "Review in Chrome. Nothing was submitted."),
      );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <section className="local-fill">
      <h3>{t("本机智能填表", "Local autofill")}</h3>
      <p>
        {session
          ? t(
              "在新开的 Chrome 窗口进入报名表，再回这里识别。若打开了多个标签，请保留目标表单为最后打开的标签。",
              "Open the registration form in the new Chrome window, then scan its newest tab here.",
            )
          : t(
              "使用独立 Chrome 窗口。请自行进入报名表，登录和验证需本人完成。确认前不会传入资料。",
              "Use a separate Chrome window. Open the form and complete any sign-in yourself. No details are sent until you confirm.",
            )}
      </p>
      {scan && (
        <div className="local-result">
          <strong>{scan.host}</strong>
          <p>
            {t("识别到", "Found ")} {scan.fields.length} {t("项可填内容", "matches")}
          </p>
          {scan.fields.map((k) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={selected.includes(k)}
                disabled={!profile?.[k] || busy}
                onChange={(e) => choose(e.target.checked ? [...selected, k] : selected.filter((x) => x !== k))}
              />
              <span>
                {en ? labels[k] : k} · {profile?.[k] || t("未填写", "No value")}
              </span>
            </label>
          ))}
          {available.length > 0 && (
            <p>
              {t(
                "勾选后点击填入，所选内容将通过本机工具交给上方网站，网站可能自动保存。",
                "Selected values will pass through the local tool to the site above. It may autosave.",
              )}
            </p>
          )}
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
      <div className="local-actions">
        <button
          type="button"
          className={"button " + (available.length ? "button-secondary" : "button-primary")}
          onClick={() => act(session ? "scan" : "open")}
          disabled={busy}
        >
          {busy
            ? t("处理中…", "Working…")
            : !session
              ? t("打开填表窗口", "Open in Chrome")
              : scan
                ? t("重新识别", "Rescan")
                : t("识别表单", "Scan form")}
        </button>
        {available.length > 0 && (
          <button
            type="button"
            className="button button-primary"
            disabled={!selected.length || busy}
            onClick={() => act("fill")}
          >
            {en ? "Fill " + selected.length + " fields" : "填入 " + selected.length + " 项"}
          </button>
        )}
      </div>
    </section>
  );
}
