"use client";
import { trackCalendarAction } from "@/components/VisitTracker";
import { useEffect, useRef, useState } from "react";
import { useCopy } from "./Locale";
import { rememberAccount, inviteGuest } from "./guest-return";
import { Icon } from "./Icon";
import { MemberForm } from "./MemberForm";
import { readSession, useMemberAccess } from "./MemberAccess";

const endpoint = "/api/account/github/";
const returnKey = "calendar.return-event";
const repository = "jordanxjason08-ironman/Hackathon";
function GithubIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 .7a11.6 11.6 0 0 0-3.67 22.6c.58.1.79-.25.79-.56v-2.16c-3.23.7-3.91-1.37-3.91-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.73.08-.72.08-.72 1.17.08 1.78 1.2 1.78 1.2 1.03 1.78 2.71 1.27 3.38.97.1-.75.41-1.27.74-1.56-2.58-.29-5.3-1.29-5.3-5.74 0-1.27.46-2.31 1.2-3.12-.12-.3-.52-1.48.12-3.08 0 0 .98-.31 3.19 1.19a11.1 11.1 0 0 1 5.82 0c2.21-1.5 3.18-1.19 3.18-1.19.65 1.6.25 2.78.13 3.08.74.81 1.19 1.85 1.19 3.12 0 4.46-2.73 5.44-5.32 5.73.42.36.79 1.07.79 2.16v3.19c0 .31.21.68.8.56A11.6 11.6 0 0 0 12 .7Z" />
    </svg>
  );
}
type Action = "login" | "login-sync" | "logout" | "sync" | "disconnect" | "star";
function Invitation({
  signingIn,
  sync,
  busy,
  act,
  close,
}: {
  signingIn: boolean;
  sync: boolean;
  busy: boolean;
  act: (action: Action) => void;
  close: () => void;
}) {
  const { t } = useCopy();
  return (
    <div className="gh-invite">
      <h2 id="gh-heading" tabIndex={-1}>
        {signingIn
          ? t("使用 GitHub 登录", "Sign in with GitHub")
          : t("愿意给黑客松日历点个 Star 吗？", "Would you star Hackathon Calendar?")}
      </h2>
      <p id="gh-note">
        {signingIn
          ? t(
              "首次登录会自动注册。同步最长 90 天，按需续期，可随时关闭。点击「愿意」才会加星。",
              "First sign-in creates an account. Sync refreshes as needed for up to 90 days. Only “Yes” adds a Star.",
            )
          : t("你的支持能帮更多人发现比赛。", "Your support helps others find hackathons.")}
      </p>
      {signingIn || sync ? (
        <button
          type="button"
          disabled={busy}
          className="button button-primary"
          onClick={() => {
            if (!signingIn) trackCalendarAction("starClick");
            act(signingIn ? "login-sync" : "star");
          }}
        >
          {signingIn && <GithubIcon />}
          {busy
            ? t("连接中…", "Connecting…")
            : signingIn
              ? t("登录并开启 Star 同步", "Sign in and enable Star sync")
              : t("愿意，在 GitHub 上点 Star", "Yes, star on GitHub")}
        </button>
      ) : (
        <a
          className="button button-primary"
          href={"https://github.com/" + repository}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => {
            trackCalendarAction("starClick");
            close();
          }}
        >
          {t("去 GitHub 点 Star", "Open GitHub to star")}
        </a>
      )}
      {signingIn && (
        <button type="button" className="gh-skip" disabled={busy} onClick={() => act("login")}>
          {t("仅登录，不开启同步", "Sign in without sync")}
        </button>
      )}
      <button type="button" disabled={busy} className="gh-skip" onClick={close}>
        {signingIn ? t("先逛逛", "Keep browsing") : t("暂时不用", "Not now")}
      </button>
    </div>
  );
}

export function GithubAccount() {
  const { en, t } = useCopy();
  const { account, setAccount, view, setView, message, say, pending, changed, complete } = useMemberAccess();
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const promptReported = useRef(false);
  const login = account?.login;
  const name = account?.nickname || (login ? "@" + login : "");
  const local = account?.linked === false && !!login;
  const member = view === "register" || view === "member" || view === "link";
  const sync = !!account?.syncUntil && account.syncUntil > Date.now();
  useEffect(() => {
    if (!account?.expiresAt && !account?.syncUntil) return;
    const expires = account.expiresAt ?? account.syncUntil!;
    const until = Math.min(expires, account.syncUntil ?? expires);
    // Browsers clamp timers longer than about 25 days.
    let timer: ReturnType<typeof setTimeout>;
    function schedule() {
      clearTimeout(timer);
      const remaining = until - Date.now();
      if (remaining > 0) timer = setTimeout(schedule, Math.min(remaining, 2147483647));
      else if (account && expires > Date.now()) setAccount({ ...account, syncUntil: null });
      else if (account) {
        setAccount({ enabled: account.enabled, passwordEnabled: account.passwordEnabled, login: null, starred: false, syncUntil: null });
        setView(null);
      }
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [account, setAccount, setView]);
  const dismissKey = "calendar.star.dismissed." + login;
  function close() {
    if (busy) return;
    pending.current = null;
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
      if (view === "prompt" || view === "login" || view === "register")
        dialog.current?.querySelector<HTMLElement>("#gh-heading")?.focus({ preventScroll: true });
    } else dialog.current?.close();
  }, [view]);
  useEffect(() => {
    // Only the automatic invitation sets view to register. A manual mode switch stays in member.
    if (view !== "register") return;
    function report() {
      if (promptReported.current || document.hidden || !dialog.current?.open) return;
      promptReported.current = true;
      trackCalendarAction("signupPrompt");
    }
    report();
    document.addEventListener("visibilitychange", report);
    return () => document.removeEventListener("visibilitychange", report);
  }, [view]);
  useEffect(() => {
    let active = true;
    let cancelInvite: (() => void) | undefined;
    const hash = location.hash;
    const result = hash.startsWith("#github-") ? hash.slice(8) : "";
    if (result) history.replaceState(history.state, "", location.pathname + location.search);
    const messages: Record<string, string> = {
      linked: t(
        "已关联 GitHub，下次可以用 GitHub 登录。Star 同步仍为关闭状态。",
        "GitHub linked. You can now sign in with GitHub. Star sync is still off.",
      ),
      conflict: t(
        "无法关联这个 GitHub 账号。请切换账号，或退出后直接使用 GitHub 登录。",
        "Could not link this GitHub account. Try another one, or sign out and sign in with GitHub.",
      ),
      welcome: t(
        "已登录。报名记录与个人资料仍只保存在当前浏览器。",
        "Signed in. Registrations and profile stay in this browser.",
      ),
      synced: t(
        "已开启 GitHub Star 同步。你可以在账号中随时关闭。",
        "GitHub Star sync is on. Turn it off anytime in your account.",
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
        const data = await readSession();
        if (!active) return;
        if (result && data.login) changed(data);
        else setAccount(data);
        if (result) {
          // Only restore navigation after OAuth. Never infer a follow from a URL or browser storage.
          try {
            const id = sessionStorage.getItem(returnKey);
            sessionStorage.removeItem(returnKey);
            if (data.login && (result === "welcome" || result === "synced") && id && /^[a-f0-9]{8}$/.test(id)) {
              location.replace((en ? "/en" : "") + "/event/" + id + hash);
              return;
            }
          } catch { /* The account page remains available without storage. */ }
        }
        if (data.login) rememberAccount();
        else if (!result && data.login === null && data.enabled && data.passwordEnabled) {
          cancelInvite = inviteGuest(() => setView((current) => current ?? "register"));
        }
        if (result && Object.hasOwn(messages, result)) {
          let dismissed = false,
            requested = false;
          try {
            requested = sessionStorage.getItem("calendar.sync.requested") === data.login;
            sessionStorage.removeItem("calendar.sync.requested");
            dismissed = localStorage.getItem("calendar.star.dismissed." + data.login) === "1";
          } catch {}
          if (
            (result === "welcome" || result === "synced") &&
            data.login &&
            !data.starred &&
            (!dismissed || (result === "synced" && requested))
          )
            setView("prompt");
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
      cancelInvite?.();
    };
  }, [en]);
  async function act(action: Action) {
    if (busy) return;
    setBusy(true);
    say("");
    try {
      const res = await fetch(endpoint + action, {
        method: "POST",
        headers: {
          "X-Calendar": "account-v1",
          "X-Lang": en ? "en" : "zh",
          "X-Login": login || "",
          ...(action === "star" ? { "X-Star-Confirm": repository } : {}),
        },
        signal: AbortSignal.timeout(action === "star" ? 49000 : 8000),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === "sync" && account) setAccount({ ...account, syncUntil: null });
        const errors: Record<string, string> = {
          session: t("登录状态已变化，请刷新后重试。", "Your session changed. Refresh to retry."),
          sync: t(
            "同步已关闭或过期，未加星。请在账号中重新开启。",
            "Sync is off or expired. No Star added. Enable sync in your account.",
          ),
          renew: t(
            "GitHub 暂时无法续期，未加星。请稍后重试。",
            "GitHub could not refresh access. No Star added. Try again later.",
          ),
          storage: t(
            "无法读取或保存账号状态。请刷新后核对，报名资料仍在本机。",
            "Could not load or save your account. Refresh to check. Your registration data stays on this device.",
          ),
          busy: t(
            "账号请求处理中，请稍后刷新查看结果。",
            "A request is in progress. Refresh shortly to check the result.",
          ),
          unavailable: t(
            "暂时无法核对 GitHub 状态，未加星。请稍后再试。",
            "Could not check GitHub. No Star was added. Try again later.",
          ),
          unknown: t(
            "无法确认是否已加星，请打开下方仓库核实。",
            "Check the repository below to confirm whether the Star was added.",
          ),
        };
        if (!Object.hasOwn(errors, data.error)) throw Error();
        say(errors[data.error]);
        setView("notice");
        return;
      }
      if (action === "logout") {
        changed({
          enabled: true,
          passwordEnabled: account?.passwordEnabled,
          login: null,
          starred: false,
          syncUntil: null,
        });
        setView(null);
        return;
      }
      if (action === "disconnect") {
        setAccount(data);
        return;
      }
      if (action === "star" && data.starred) {
        setAccount(data);
        say(
          t(
            "已在 GitHub 给黑客松日历点了 Star，感谢支持！",
            "Hackathon Calendar is starred on GitHub. Thank you!",
          ),
        );
        setView("notice");
        return;
      }
      if (action === "sync" && login)
        try {
          sessionStorage.setItem("calendar.sync.requested", login);
        } catch {}
      if (new URL(data.url).origin !== "https://github.com") throw Error();
      if (action === "login" || action === "login-sync") {
        try {
          const id = pending.current?.eventId;
          if (id) sessionStorage.setItem(returnKey, id);
          else sessionStorage.removeItem(returnKey);
        } catch { /* OAuth still works when storage is disabled. */ }
      }
      window.location.assign(data.url);
    } catch {
      say(
        action === "star"
          ? t(
              "未收到 GitHub 确认，请打开下方仓库核实 Star 状态。",
              "No confirmation received. Check the repository below before trying again.",
            )
          : t(
              "无法连接账号服务。请刷新页面再试，报名资料仍保存在本机。",
              "Account service unavailable. Refresh and retry. Your profile is still on this device.",
            ),
      );
      setView("notice");
    } finally {
      setBusy(false);
    }
  }
  const star = view === "prompt" || view === "login";
  return (
    <>
      {account?.enabled ? (
        <button
          type="button"
          className="gh-trigger"
          title={login ? name : t("登录", "Sign in")}
          aria-label={login ? t("我的账号", "My account") + " " + name : t("登录", "Sign in")}
          onClick={() => setView(login ? "account" : account.passwordEnabled ? "member" : "login")}
          disabled={busy}
        >
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          >
            <circle cx="12" cy="7.5" r="4" />
            <path d="M4 21v-1a8 7 0 0 1 16 0v1" />
          </svg>
          <span>{login ? name : busy ? t("连接中", "Connecting") : t("登录", "Sign in")}</span>
        </button>
      ) : (
        <span className="free-note">{t("免费浏览", "Free to browse")}</span>
      )}
      <dialog
        className="gh-modal"
        data-member={member || undefined}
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
        {member ? (
          <MemberForm
            link={view === "link"}
            registerFirst={view === "register"}
            login={login}
            githubIcon={<GithubIcon />}
            github={() => setView("login")}
            close={close}
            busy={busy}
            setBusy={setBusy}
            complete={(value) => {
              rememberAccount();
              complete(value);
            }}
          />
        ) : star ? (
          <Invitation signingIn={view === "login"} sync={sync} busy={busy} act={act} close={close} />
        ) : (
          <div className="gh-body">
            <header>
              <span className="gh-who">{login ? name : "GitHub"}</span>
              <button type="button" className="icon-button" aria-label={t("关闭", "Close")} onClick={close}>
                <Icon name="close" />
              </button>
            </header>
            <h2 id="gh-heading">
              {view === "notice" ? t("账号提示", "Account update") : t("我的账号", "My account")}
            </h2>
            <p role="status">
              {message ||
                t(
                  "报名资料与跟进记录仍保存在本浏览器，不会同步到 GitHub。",
                  "Your profile and registrations stay in this browser. They don’t sync to GitHub.",
                )}
            </p>
            {view === "account" && local && (
              <div className="gh-sync">
                <button
                  className="button button-secondary"
                  disabled={busy}
                  type="button"
                  onClick={() => setView("link")}
                >
                  <GithubIcon />
                  {t("关联 GitHub", "Link GitHub")}
                </button>
              </div>
            )}
            {view === "account" && login && !local && (
              <div className="gh-sync">
                {account?.nickname && (
                  <p>
                    {t("已关联 GitHub", "GitHub linked")} @{login}
                  </p>
                )}
                <p role="status">
                  {sync
                    ? t("Star 同步已开启，至 ", "Star sync is on until ") +
                      new Date(account.syncUntil!).toLocaleString(en ? "en" : "zh-CN", {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      }) +
                      t("。关闭同步不会取消已点的 Star。", ". Turning it off keeps existing Stars.")
                    : t(
                        "同步最长 90 天，按需自动续期。开启后仍需你确认才会加星。",
                        "Sync is off. Access refreshes as needed for up to 90 days. You still choose whether to star.",
                      )}
                </p>
                <button
                  type="button"
                  disabled={busy}
                  className="button button-secondary"
                  onClick={() => act(sync ? "disconnect" : "sync")}
                >
                  {sync
                    ? t("关闭 GitHub Star 同步", "Turn off GitHub Star sync")
                    : t("开启 GitHub Star 同步", "Enable GitHub Star sync")}
                </button>
              </div>
            )}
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
