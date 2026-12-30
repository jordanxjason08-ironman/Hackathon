"use client";
import { useState, useRef, type ReactNode, type FormEvent } from "react";
import { validateMember, type FormMode } from "@/lib/member-input";
import { Icon } from "./Icon";
import { useCopy } from "./Locale";

export type Account = {
  login: string | null;
  enabled: boolean;
  starred: boolean;
  syncUntil: number | null;
  passwordEnabled?: boolean;
  scope?: string;
  expiresAt?: number;
  nickname?: string | null;
  linked?: boolean;
};

export function MemberForm({
  link,
  registerFirst = false,
  login,
  githubIcon,
  github,
  close,
  complete,
  busy,
  setBusy,
}: {
  link: boolean;
  registerFirst?: boolean;
  login?: string | null;
  githubIcon: ReactNode;
  github: () => void;
  close: () => void;
  complete: (account: Account) => void;
  busy: boolean;
  setBusy: (value: boolean) => void;
}) {
  const { t, en } = useCopy();
  const [mode, setMode] = useState<FormMode>(link ? "link" : registerFirst ? "register" : "password");
  const [error, fail] = useState("");
  const [visible, show] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const register = mode === "register";
  const title = link
    ? t("关联 GitHub", "Link GitHub")
    : register
      ? t("注册账号", "Create account")
      : t("登录", "Sign in");
  const messages: Record<string, string> = {
    name_required: t("请填写昵称。", "Enter your display name."),
    nickname: t(
      "昵称需为 3–24 个字，可用文字、数字、下划线或短横线。请勿用手机号。",
      "Use 3–24 letters, numbers, underscores or hyphens. Don’t use a phone number.",
    ),
    contact_required: t("请填写手机号或邮箱。", "Enter your phone number or email."),
    contact: t(
      "请输入 11 位大陆手机号、带 + 区号的其他号码或完整邮箱。",
      "Enter a complete email or a phone number with country code, such as +1.",
    ),
    password_required: t("请填写密码。", "Enter your password."),
    password: t("密码需要 8–128 个字符。", "Use 8–128 characters for your password."),
    credentials: link
      ? t("密码不正确，请重新输入本站密码。", "Enter the correct password for this site.")
      : t(
          "手机号、邮箱或密码不正确，请核对。没有账号可先注册。",
          "Check your phone or email and password. New here? Create an account.",
        ),
    registration: t(
      "未能注册，请核对手机号或邮箱。已有账号请直接登录。",
      "Could not register. Check your phone or email, or sign in if you already have an account.",
    ),
    limit: t("尝试次数过多，请 10 分钟后再试。", "Too many attempts. Try again in 10 minutes."),
    session: t(
      "登录状态已变化，请刷新页面后查看账号。",
      "Your session changed. Refresh to check your account.",
    ),
    busy: t("登录请求较多，请稍后再试。", "Sign-in is busy. Try again shortly."),
    network: t(
      "暂时无法确认结果。输入已保留，请检查网络后重试。",
      "Couldn’t confirm the result. Check your connection and retry. Your entries are still here.",
    ),
    storage: t(
      "暂时无法保存账号状态。请稍后再试，已注册请直接登录。",
      "Could not save account status. Try again shortly, or sign in if already registered.",
    ),
  };
  const field =
    error.startsWith("name") || error === "nickname"
      ? "nickname"
      : error.startsWith("contact") || error === "registration"
        ? "contact"
        : error.startsWith("password") || error === "credentials"
          ? "password"
          : "";
  function report(code: string) {
    fail(code);
    const name =
      code.startsWith("name") || code === "nickname"
        ? "nickname"
        : code.startsWith("contact") || code === "registration"
          ? "contact"
          : "password";
    form.current?.querySelector<HTMLInputElement>('input[name="' + name + '"]')?.focus();
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const input = {
      nickname: String(data.get("nickname") || ""),
      contact: String(data.get("contact") || ""),
      password: String(data.get("password") || ""),
    };
    const problem = validateMember(mode, input);
    if (problem) return report(problem);
    setBusy(true);
    fail("");
    try {
      const res = await fetch("/api/account/github/" + mode, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Calendar": "account-v1",
          "X-Lang": en ? "en" : "zh",
          "X-Login": login || "",
        },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(12000),
      });
      const result = await res.json();
      if (!res.ok) return report(Object.hasOwn(messages, result.error) ? result.error : "network");
      if (link) {
        if (new URL(result.url).origin !== "https://github.com") throw Error();
        window.location.assign(result.url);
        return;
      }
      if (!result.login) throw Error();
      complete(result);
    } catch {
      report("network");
    } finally {
      setBusy(false);
    }
  }
  function switchMode() {
    fail("");
    show(false);
    setMode(register ? "password" : "register");
    requestAnimationFrame(() => form.current?.querySelector<HTMLInputElement>("input")?.focus());
  }
  return (
    <form
      ref={form}
      method="post"
      noValidate
      className="member-form"
      onSubmit={submit}
      onInput={() => fail("")}
    >
      <header>
        <h2 id="gh-heading" tabIndex={-1}>
          {title}
        </h2>
        <button
          className="icon-button"
          disabled={busy}
          type="button"
          aria-label={t("关闭", "Close")}
          onClick={close}
        >
          <Icon name="close" />
        </button>
      </header>
      {register && (
        <p className="member-benefit">
          {t(
            "注册后，你可以把个人资料保存在当前浏览器，下次报名时直接复用。",
            "After signing up, you can save your details in this browser and reuse them for future applications.",
          )}
        </p>
      )}
      {link && (
        <p>
          {t(
            "请先确认本站密码，再到 GitHub 授权。关联后可以用 GitHub 登录，Star 同步需另行开启。",
            "Confirm your password, then authorize GitHub sign-in. Star sync is a separate choice.",
          )}
        </p>
      )}
      {register && (
        <label>
          {t("昵称", "Display name")}
          <input
            name="nickname"
            autoComplete="nickname"
            placeholder={t("3–24 个字，可重名", "3–24 characters")}
            required
            aria-invalid={field === "nickname"}
          />
        </label>
      )}
      {!link && (
        <label key="contact">
          {t("手机号或邮箱", "Phone or email")}
          <input
            name="contact"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={t("请输入手机号或邮箱", "Enter your phone or email")}
            required
            aria-invalid={field === "contact"}
          />
        </label>
      )}
      <div className="member-secret">
        <label htmlFor="member-password">
          {link ? t("本站密码", "Site password") : t("密码", "Password")}
        </label>
        <input
          key={mode}
          id="member-password"
          type={visible ? "text" : "password"}
          required
          name="password"
          autoComplete={register ? "new-password" : "current-password"}
          aria-invalid={field === "password"}
          placeholder={
            register ? t("8–128 个字符", "8–128 characters") : t("请输入密码", "Enter your password")
          }
        />
        <button
          type="button"
          aria-label={visible ? t("隐藏密码", "Hide password") : t("显示密码", "Show password")}
          aria-pressed={visible}
          onClick={() => show(!visible)}
        >
          <svg
            width="19"
            height="19"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M2 12Q12 -3 22 12Q12 27 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="M3 3L21 21" />}
          </svg>
        </button>
      </div>
      {register && (
        <p>
          {t(
            "手机号或邮箱仅用作登录名。暂不支持找回密码，请妥善保存。",
            "Your phone or email is your sign-in ID. Keep your password safe. Recovery isn’t available yet.",
          )}
        </p>
      )}
      {error && (
        <p className="member-error" role="alert">
          {messages[error]}
        </p>
      )}
      <button disabled={busy} className="button button-primary" type="submit">
        {busy
          ? t("请稍候…", "Please wait…")
          : register
            ? t("注册并登录", "Create account")
            : link
              ? t("继续前往 GitHub", "Continue to GitHub")
              : title}
      </button>
      {!link && (
        <>
          <div className="member-or">{t("或", "or")}</div>
          <button disabled={busy} className="button button-secondary" type="button" onClick={github}>
            {githubIcon}
            {register
              ? t("使用 GitHub 注册", "Sign up with GitHub")
              : t("使用 GitHub 登录", "Sign in with GitHub")}
          </button>
          <button type="button" className="member-switch" disabled={busy} onClick={switchMode}>
            {register ? t("已有账号？", "Already have an account? ") : t("还没有账号？", "New here? ")}
            <strong>{register ? t("登录", "Sign in") : t("注册", "Create account")}</strong>
          </button>
        </>
      )}
    </form>
  );
}
