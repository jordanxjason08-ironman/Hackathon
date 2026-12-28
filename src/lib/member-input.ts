export type FormMode = "register" | "password" | "link";
export function contactKey(value: string) {
  const text = value.trim().toLowerCase();
  if (text.includes("@")) {
    if (text.length > 254) return "";
    const parts = text.split("@");
    if (parts.length !== 2) return "";
    const [user, domain] = parts;
    if (
      !user ||
      user.length > 64 ||
      !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(user) ||
      user.startsWith(".") ||
      user.endsWith(".") ||
      user.includes("..")
    )
      return "";
    const labels = domain.split(".");
    if (
      labels.length < 2 ||
      !labels.every((x) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(x)) ||
      !/[a-z]/.test(labels.at(-1)!)
    )
      return "";
    return text;
  }
  const n = text.replace(/[ ()-]/g, "");
  if (/^1[3-9]\d{9}$/.test(n)) return "+86" + n;
  return /^\+[1-9]\d{7,14}$/.test(n) && (!n.startsWith("+86") || /^\+861[3-9]\d{9}$/.test(n)) ? n : "";
}
export type Credentials = { nickname: string; contact: string; password: string };
export function validateMember(mode: FormMode, input: Credentials) {
  if (mode === "register") {
    const name = input.nickname.trim();
    if (!name) return "name_required";
    if (!/^[\p{L}\p{N}_-]{3,24}$/u.test(name) || /^\d{8,}$/.test(name)) return "nickname";
  }
  if (mode !== "link") {
    if (!input.contact.trim()) return "contact_required";
    if (!contactKey(input.contact)) return "contact";
  }
  const length = Array.from(input.password).length;
  if (!input.password.trim()) return "password_required";
  if (length > 128 || (mode === "register" && length < 8)) return "password";
  return null;
}
