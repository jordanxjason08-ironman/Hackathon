"use client";
import { useEffect, useRef, useState } from "react";
import { useCopy } from "./Locale";
import { Icon } from "./Icon";

const endpoint = "/api/account/github/";
const repository = "jordanxjason08-ironman/Hackathon";
type Account = { login: string | null; starred: boolean; enabled: boolean };
function StarInvitation({ busy, accept, decline }: { busy: boolean; accept: () => void; decline: () => void }) {
  const { en, t } = useCopy();
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(endpoint + "stars", { signal: ctrl.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Number.isSafeInteger(data?.stars) && data.stars >= 0) setCount(data.stars);
      })
      .catch(() => {
        /* The repository link works without the optional count. */
      });
    return () => ctrl.abort();
  }, []);
  return (
    <div className="gh-invite">
      <h2 id="gh-heading" tabIndex={-1}>
        {t("愿意给黑客松日历点个 Star 吗？", "Would you star Hackathon Calendar?")}
      </h2>
      <p id="gh-note">{t("你的支持能帮更多人发现比赛。", "Your support helps others find hackathons.")}</p>
      <a href={"https://github.com/" + repository} target="_blank" rel="noopener noreferrer" title={repository}>
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="currentColor"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        >
          <path d="m12 2 3.1 6.35 7 1.02-5.06 4.93 1.2 6.96L12 18l-6.24 3.26 1.2-6.96L1.9 9.37l7-1.02Z" />
        </svg>
        <span>
          {count === null ? (
            t("在 GitHub 上查看项目", "View project on GitHub")
          ) : en ? (
            <>
              <strong>{count.toLocaleString("en")}</strong>
              {count === 1 ? " star on GitHub" : " stars on GitHub"}
            </>
          ) : (
            <>
              GitHub 上已有 <strong>{count.toLocaleString("zh-CN")}</strong> 个 Star
            </>
          )}
        </span>
        <span className="sr-only">{repository}</span>
      </a>
      <button type="button" disabled={busy} className="button button-primary" onClick={accept}>
        {busy ? t("连接中…", "Connecting…") : t("愿意，去 GitHub 授权加星", "Yes, star on GitHub")}
      </button>
      <button type="button" className="gh-skip" onClick={decline}>
        {t("暂时不用", "Not now")}
      </button>
    </div>
  );
}

export function GithubAccount() {
  const { en, t } = useCopy();
  const [account, setAccount] = useState<Account | null>(null);
  const [view, setView] = useState<"account" | "prompt" | "notice" | null>(null);
  const [message, say] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const login = account?.login;
  const dismissKey = "calendar.star.dismissed." + login;
  function close() {
    if (view === "prompt" && login) {
      try {
        localStorage.setItem(dismissKey, "1");
      } catch {
        /* private window */
      }
    }
    setView(null);
    say("");
  }
  useEffect(() => {
    if (view) {
      dialog.current?.showModal();
      if (view === "prompt")
        dialog.current?.querySelector<HTMLElement>("#gh-heading")?.focus({ preventScroll: true });
    } else dialog.current?.close();
  }, [view]);
  useEffect(() => {
    let active = true;
    const hash = location.hash;
    const result = hash.startsWith("#github-") ? hash.slice(8) : "";
    if (result) history.replaceState(history.state, "", location.pathname + location.search);
    const messages: Record<string, string> = {
      welcome: t(
        "已登录。报名记录与个人资料仍只保存在当前浏览器。",
        "Signed in. Registrations and profile stay in this browser.",
      ),
      starred: t("已为黑客松日历点亮 Star，谢谢你的支持！", "You starred Hackathon Calendar. Thank you!"),
      already: t("你已经给项目点过 Star，谢谢支持！", "You’ve already starred the project. Thank you!"),
      cancel: t("已取消 GitHub 授权，本次没有加星。", "Authorization cancelled. No star was added."),
      expired: t(
        "授权已过期或浏览器已变化，请重新发起。",
        "Authorization expired or the browser changed. Please retry.",
      ),
      different: t(
        "两次授权的 GitHub 账号不同。请切回登录账号后再试，未加星。",
        "Accounts differ. Switch back to your signed-in account. No star added.",
      ),
      retry: t("未能核对 GitHub 身份，请稍后重试。", "Could not verify your GitHub identity. Please retry."),
      unavailable: t(
        "无法确认当前 Star 状态，未执行加星。可打开仓库查看。",
        "Could not check your Star. No change made. See the repository.",
      ),
      unknown: t(
        "GitHub 未确认加星结果，请到仓库核实。",
        "GitHub did not confirm the change. Check the repository.",
      ),
    };
    async function load() {
      try {
        const res = await fetch(endpoint + "session", { cache: "no-store", signal: AbortSignal.timeout(6000) });
        if (!res.ok) throw Error();
        const data: Account = await res.json();
        if (!active) return;
        setAccount(data);
        if (result && Object.hasOwn(messages, result)) {
          let dismissed = false;
          try {
            dismissed = localStorage.getItem("calendar.star.dismissed." + data.login) === "1";
          } catch {}
          if (result === "welcome" && data.login && !data.starred && !dismissed) setView("prompt");
          else {
            say(messages[result]);
            setView("notice");
          }
        }
      } catch {
        if (active && result) {
          say(t("暂时无法读取登录状态，请刷新页面。", "Refresh to check sign-in status."));
          setView("notice");
        }
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [en]);
  async function act(action: "login" | "logout" | "star") {
    if (busy) return;
    setBusy(true);
    say("");
    try {
      const res = await fetch(endpoint + action, {
        method: "POST",
        headers: { "X-Calendar": "account-v1", "X-Lang": en ? "en" : "zh", "X-Login": login || "" },
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 409) {
        say(t("登录状态已变化，请刷新后重试。", "Your session changed. Refresh to retry."));
        setView("notice");
        return;
      }
      if (!res.ok) throw Error();
      const data = await res.json();
      if (action === "logout") {
        setAccount({ enabled: true, login: null, starred: false });
        close();
        return;
      }
      if (data.starred) {
        setAccount((a) => a && { ...a, starred: true });
        setView("account");
        return;
      }
      if (new URL(data.url).origin !== "https://github.com") throw Error();
      window.location.assign(data.url);
    } catch {
      say(
        t(
          "无法连接账号服务。请刷新页面再试，报名资料仍保存在本机。",
          "Account service unavailable. Refresh and retry. Your profile is still on this device.",
        ),
      );
      setView("notice");
    } finally {
      setBusy(false);
    }
  }
  const star = view === "prompt";
  return (
    <>
      {account?.enabled ? (
        <button
          type="button"
          className="gh-trigger"
          title={login ? "@" + login : t("使用 GitHub 登录", "Sign in with GitHub")}
          aria-label={
            login
              ? t("GitHub 账号", "GitHub account") + " @" + login
              : t("使用 GitHub 登录", "Sign in with GitHub")
          }
          onClick={() => (login ? setView("account") : void act("login"))}
          disabled={busy}
        >
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.1.79-.25.79-.56v-2.16c-3.23.7-3.91-1.37-3.91-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.73.08-.72.08-.72 1.17.08 1.78 1.2 1.78 1.2 1.03 1.78 2.71 1.27 3.38.97.1-.75.41-1.27.74-1.56-2.58-.29-5.3-1.29-5.3-5.74 0-1.27.46-2.31 1.2-3.12-.12-.3-.52-1.48.12-3.08 0 0 .98-.31 3.19 1.19a11.1 11.1 0 0 1 5.82 0c2.21-1.5 3.18-1.19 3.18-1.19.65 1.6.25 2.78.13 3.08.74.81 1.19 1.85 1.19 3.12 0 4.46-2.73 5.44-5.32 5.73.42.36.79 1.07.79 2.16v3.19c0 .31.21.68.8.56A11.6 11.6 0 0 0 12 .7Z" />
          </svg>
          <span>{login ? "@" + login : busy ? t("连接中", "Connecting") : t("GitHub 登录", "Sign in")}</span>
        </button>
      ) : (
        <span className="free-note">{t("免费开放 · 无需登录", "Free · No account needed")}</span>
      )}
      <dialog
        className="gh-modal"
        data-invite={star || undefined}
        aria-describedby={star ? "gh-note" : undefined}
        ref={dialog}
        aria-labelledby="gh-heading"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        {star ? (
          <StarInvitation busy={busy} accept={() => act("star")} decline={close} />
        ) : (
          <div className="gh-body">
            <header>
              <span className="gh-who">{login ? "@" + login : "GitHub"}</span>
              <button type="button" className="icon-button" aria-label={t("关闭", "Close")} onClick={close}>
                <Icon name="close" />
              </button>
            </header>
            <h2 id="gh-heading">
              {view === "notice" ? t("GitHub 消息", "GitHub update") : t("GitHub 账号", "GitHub account")}
            </h2>
            <p role="status">
              {message ||
                t(
                  "报名资料与跟进记录仍保存在本浏览器，不会同步到 GitHub。",
                  "Your profile and registrations stay in this browser. They don’t sync to GitHub.",
                )}
            </p>
            <a href={"https://github.com/" + repository} target="_blank" rel="noopener noreferrer">
              {repository}
              <Icon name="external" />
            </a>
            <footer>
              {view === "account" && login && (
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={busy}
                  onClick={() => act("logout")}
                >
                  {t("退出登录", "Sign out")}
                </button>
              )}
              {view === "notice" ? (
                <button className="button button-secondary" onClick={close}>
                  {t("知道了", "Done")}
                </button>
              ) : account?.starred ? (
                <span>{t("已加星", "Starred")}</span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  className="button button-primary"
                  onClick={() => setView("prompt")}
                >
                  {t("支持项目", "Support project")}
                </button>
              )}
            </footer>
          </div>
        )}
      </dialog>
    </>
  );
}
