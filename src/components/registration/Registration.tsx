"use client";
import { trackCalendarAction } from "@/components/VisitTracker";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useCopy } from "../Locale";
import { Icon } from "../Icon";
import { keys, labels, platform, prefill, type Field, type Profile, type Match } from "@/lib/registration";
import sample from "@/lib/registration-sample.json";
import { LocalFill } from "./LocalFill";
import { useSupport, readSupport, enableLocal, liveOrigin } from "./Support";

const storageKey = "calendar.profile.v1";
type Target = { id: string; title: string; url: string };
function loadProfile() {
  const parsed = JSON.parse(localStorage.getItem(storageKey) || "null");
  const result: Profile = {};
  for (const key of keys)
    if (typeof parsed?.[key] === "string" && parsed[key].trim()) result[key] = parsed[key].trim();
  return Object.keys(result).length ? result : null;
}
export function Registration({ target, match }: { target?: Target; match?: Match }) {
  const { t } = useCopy();
  const local = useSupport()?.local;
  const tested = local?.some((e) => e.id === target?.id);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className={"button reg-open " + (match ? "button-primary" : "button-secondary")}
        onClick={() => {
          if (target && match) trackCalendarAction("apply");
          setOpen(true);
        }}
      >
        {!target
          ? t("我的报名资料", "Registration profile")
          : match
            ? t("智能报名", "Smart registration")
            : tested
              ? t("本机智能填表", "Local autofill")
              : local
                ? t("尝试智能填表", "Try autofill")
                : t("报名助手", "Registration helper")}
      </button>
      {open && createPortal(<Sheet target={target} match={match} close={() => setOpen(false)} />, document.body)}
    </>
  );
}
export function RegistrationSummary() {
  const data = useSupport();
  const { en, t, path } = useCopy();
  return (
    <div className="reg-summary">
      <Registration />
      {data && (
        <>
          <span>
            {en
              ? data.active +
                " entries · " +
                data.matches.length +
                " prefill · " +
                (data.active - data.matches.length) +
                " copy"
              : data.active +
                " 场有入口 · " +
                data.matches.length +
                " 场智能报名 · " +
                (data.active - data.matches.length) +
                " 场可复制资料"}
          </span>
          {data.local?.map((m) => (
            <a key={m.id} href={path("/event/" + m.id)}>
              {t("试用本机智能填表", "Try local autofill")} · {m.title.split("\n")[0]}
            </a>
          ))}
          {data.matches.map((m) => (
            <a key={m.id} href={path("/event/" + m.id)}>
              {t("试用智能报名", "Try prefill")} · {en ? m.english : m.title}
            </a>
          ))}
        </>
      )}
    </div>
  );
}
function Sheet({ target, match, close }: { target?: Target; match?: Match; close: () => void }) {
  const { en, t } = useCopy();
  const local = useSupport()?.local;
  const dialog = useRef<HTMLDialogElement>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [draft, edit] = useState<Profile | null>(null);
  const [selected, select] = useState<Field[]>([]);
  const [notice, tell] = useState("");
  const [ready, allow] = useState(false);
  const [failed, fail] = useState(false);
  const [copied, mark] = useState<Field | null>(null);
  const [blocked, block] = useState(false);
  const data = profile || sample;
  const smart = !!target && !!match && !failed;
  const fieldName = (k: Field) => (en ? labels[k] : k);
  const available = keys.filter((k) => data[k] && (!smart || match.fields.includes(k)));
  const picked = available.filter((k) => selected.includes(k));
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    try {
      const current = loadProfile();
      setProfile(current);
      select(current ? [] : keys);
    } catch {
      block(true);
      select(keys);
    }
    return () => {
      el.close();
    };
  }, []);
  const signature = JSON.stringify(match);
  useEffect(() => {
    if (!signature) return;
    let live = true;
    allow(false);
    readSupport().then((res) => {
      if (!live) return;
      const found = res?.matches.some((m) => JSON.stringify(m) === signature);
      allow(!!found);
      fail(!found);
    });
    return () => {
      live = false;
    };
  }, [signature]);
  function save() {
    if (!draft) return;
    const clean: Profile = {};
    for (const key of keys) if (draft[key]?.trim()) clean[key] = draft[key]!.trim();
    if (!Object.keys(clean).length) {
      tell(t("请至少填一项资料后再保存。", "Fill in at least one field to save."));
      return;
    }
    if (clean.邮箱 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.邮箱)) {
      tell(t("邮箱格式有误，请按 name@example.com 填写。", "Enter an email such as name@example.com."));
      dialog.current?.querySelector<HTMLInputElement>('[name="邮箱"]')?.focus();
      return;
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify(clean));
    } catch {
      tell(
        t(
          "本机无法保存，请允许网站存储后重试。已填写的内容仍在。",
          "Allow site storage and retry. Your draft is still here.",
        ),
      );
      return;
    }
    setProfile(clean);
    edit(null);
    select([]);
    mark(null);
    block(false);
    tell(t("已保存在当前浏览器。", "Saved in this browser."));
  }
  function clear() {
    if (
      !confirm(
        t(
          "删除此浏览器保存的报名资料？报名跟进记录会保留。",
          "Delete this profile from the browser? Your registrations will stay.",
        ),
      )
    )
      return;
    try {
      localStorage.removeItem(storageKey);
    } catch {
      tell(t("无法删除资料，请检查网站存储权限。", "Check site storage permissions to delete this profile."));
      return;
    }
    setProfile(null);
    select(keys);
    mark(null);
    tell(t("已清除个人资料，当前显示示例。", "Profile removed. Showing sample data."));
  }
  async function copy(k: Field) {
    try {
      await navigator.clipboard.writeText(data[k]!);
      mark(k);
      tell(fieldName(k) + t("已复制", " copied"));
    } catch {
      const el = dialog.current?.querySelector('[data-copy="' + k + '"]');
      if (el) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const s = window.getSelection();
        s?.removeAllRanges();
        s?.addRange(range);
      }
      tell(
        t("浏览器未允许复制，请手动复制已选文字。", "Clipboard unavailable. Copy the highlighted text manually."),
      );
    }
  }
  function go() {
    if (!smart || !ready) return;
    const link = prefill(target.url, data, picked);
    if (link) {
      trackCalendarAction("apply");
      window.open(link, "_blank", "noopener,noreferrer");
    }
  }
  const host = target && platform(target.url);
  const heading = draft
    ? t("编辑报名资料", "Edit profile")
    : !target
      ? t("我的报名资料", "Registration profile")
      : smart
        ? t("智能报名", "Smart registration")
        : local
          ? t("智能填表与复制", "Autofill and copy")
          : t("报名助手", "Registration helper");
  return (
    <dialog
      className="reg-sheet"
      ref={dialog}
      aria-label={heading}
      onCancel={(e) => {
        e.preventDefault();
        if (draft) {
          edit(null);
          tell("");
        } else close();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="reg-head">
        <div>
          <h2>{heading}</h2>
          {target && (
            <p>
              {en && host === "飞书" ? "Feishu" : en && host === "腾讯问卷" ? "Tencent Survey" : host} ·{" "}
              {target.title}
            </p>
          )}
        </div>
        <button type="button" className="icon-button" aria-label={t("关闭", "Close")} onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <div className="reg-scroll" key={draft ? "edit" : "read"}>
        {draft ? (
          <>
            <p>
              {t(
                "全部选填。保存后仅存放在当前浏览器，填写自己要用的项目即可。",
                "All fields are optional. Save only what you need in this browser.",
              )}
            </p>
            <div className="reg-edit">
              {keys.map((k) => (
                <label key={k}>
                  {fieldName(k)}
                  <textarea
                    name={k}
                    rows={k === "介绍自己" ? 4 : 1}
                    maxLength={k === "介绍自己" ? 500 : 120}
                    value={draft[k] || ""}
                    onChange={(e) => {
                      edit({ ...draft, [k]: e.target.value });
                      tell("");
                    }}
                  />
                </label>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="reg-controls">
              <strong>
                {profile ? t("个人资料", "Your profile") : t("示例资料 · 请勿提交", "Sample data · Do not submit")}
              </strong>
              <button
                type="button"
                onClick={() => {
                  edit(profile || {});
                  tell("");
                }}
              >
                {profile ? t("编辑资料", "Edit profile") : t("填写我的资料", "Add my details")}
              </button>
            </div>
            {blocked && (
              <p>
                {t(
                  "无法读取本机资料。请检查网站存储权限。",
                  "Check browser storage permissions to load your profile.",
                )}
              </p>
            )}
            {target && !local && !smart && window.location.origin === liveOrigin && (
              <section className="local-fill">
                <h3>{t("尝试智能填表", "Try autofill")}</h3>
                <p>
                  {t(
                    "先在电脑上启动开源工具，再连接本机 Chrome。登录和提交由你完成。",
                    "Start the desktop helper before connecting Chrome. You sign in and submit yourself.",
                  )}
                </p>
                <div className="local-actions">
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={async () => {
                      tell(t("正在连接…", "Connecting…"));
                      tell(
                        (await enableLocal())
                          ? ""
                          : t(
                              "未连接。请按说明启动工具，允许访问本机后再试。",
                              "Start the helper and allow local access, then retry.",
                            ),
                      );
                    }}
                  >
                    {t("连接本机工具", "Connect helper")}
                  </button>
                  <a
                    className="text-link"
                    href="https://github.com/jordanxjason08-ironman/Hackathon/blob/main/docs/registration.md"
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("使用说明", "Setup guide")}
                  </a>
                </div>
              </section>
            )}
            {target && local && !smart && <LocalFill profile={data} target={target} />}
            <p>
              {!target
                ? t(
                    "报名时可逐项复制。支持预填的表单可勾选要带入的内容。",
                    "Copy individual values or select fields for a verified form.",
                  )
                : smart
                  ? t(
                      "勾选想带入飞书的项目，打开后逐项核对。选项不匹配时请手动选择。",
                      "Choose fields for Feishu. Check values and adjust any unmatched options.",
                    )
                  : local
                    ? t(
                        "也可以逐项复制资料，在官方页面手动填写。",
                        "Or copy individual values to the official page.",
                      )
                    : t(
                        "此入口尚未验证自动填表。打开官方页面后，回到这里复制所需资料。",
                        "Prefill is unverified. Open the official page and copy the fields you need here.",
                      )}
            </p>
            {smart && available.length > 0 && (
              <div className="reg-controls">
                <span>
                  {t("已选", "Selected")} {picked.length} / {available.length}
                </span>
                <button type="button" onClick={() => select(picked.length === available.length ? [] : available)}>
                  {picked.length === available.length ? t("取消全选", "Deselect all") : t("全选", "Select all")}
                </button>
              </div>
            )}
            {available.map((k) => (
              <div className="reg-line" key={k}>
                <label>
                  {smart && (
                    <input
                      type="checkbox"
                      checked={picked.includes(k)}
                      onChange={(e) => select(e.target.checked ? [...picked, k] : picked.filter((v) => v !== k))}
                    />
                  )}
                  <span>
                    <small>{fieldName(k)}</small>
                    <span data-copy={k}>{data[k]}</span>
                  </span>
                </label>
                <button type="button" aria-label={t("复制", "Copy ") + fieldName(k)} onClick={() => copy(k)}>
                  {copied === k ? t("已复制", "Copied") : t("复制", "Copy")}
                </button>
              </div>
            ))}
            {!available.length && (
              <p>
                {t(
                  "没有可预填的资料，请编辑资料或打开官方页。",
                  "No matching fields. Edit your profile or open the official page.",
                )}
              </p>
            )}
          </>
        )}
      </div>
      <div className="reg-footer">
        <div role="status">{notice}</div>
        {!draft && smart && (
          <p>
            {t(
              "所选资料会写入飞书网址和浏览记录，仍需本人确认提交。",
              "Selected details appear in the Feishu URL and history. Submit manually.",
            )}
          </p>
        )}
        <div>
          {draft ? (
            <>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => {
                  edit(null);
                  tell("");
                }}
              >
                {t("取消", "Cancel")}
              </button>
              <button className="button button-primary" type="button" onClick={save}>
                {t("保存到本机", "Save locally")}
              </button>
            </>
          ) : !target ? (
            <>
              {profile && (
                <button type="button" className="reg-clear" onClick={clear}>
                  {t("清除资料", "Delete profile")}
                </button>
              )}
              <button type="button" className="button button-secondary" onClick={close}>
                {t("完成", "Done")}
              </button>
            </>
          ) : (
            <>
              <a
                className={"button " + (smart || local ? "button-secondary" : "button-primary")}
                href={target.url}
                onClick={() => trackCalendarAction("apply")}
                target="_blank"
                rel="noopener noreferrer"
              >
                {smart ? t("打开空表", "Blank form") : t("打开官方页面", "Open official page")}
                <Icon name="external" />
              </a>
              {smart && (
                <button
                  className="button button-primary"
                  type="button"
                  disabled={!ready || !picked.length}
                  onClick={go}
                >
                  {!ready
                    ? t("核对中…", "Checking…")
                    : !picked.length
                      ? t("请先选择资料", "Select fields")
                      : en
                        ? "Prefill " + picked.length + " fields"
                        : "预填 " + picked.length + " 项资料"}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
