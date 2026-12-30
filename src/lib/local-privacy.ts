// The per-account keys live only for the duration of the local operation.
// No registration fields or tracking records leave this browser.
export type Sealed = { sealed: 1; iv: string; body: string };
const text = new TextEncoder();
const decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function encode(bytes: ArrayBuffer) {
  let value = "";
  for (const byte of new Uint8Array(bytes)) value += String.fromCharCode(byte);
  return btoa(value);
}

export function isSealed(value: unknown): value is Sealed {
  const row = value as Partial<Sealed> | null;
  return row?.sealed === 1 && typeof row.iv === "string" && typeof row.body === "string";
}

export async function localPrivacy(owner: string) {
  const res = await fetch("/api/account/github/local-key", {
    method: "POST",
    headers: { "X-Calendar": "account-v1", "X-Calendar-Scope": owner },
    cache: "no-store",
    referrerPolicy: "same-origin",
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw Error("local storage locked");
  const bytes = new Uint8Array(await res.arrayBuffer());
  const { subtle } = crypto;
  try {
    if (bytes.length !== 64) throw Error("local storage unavailable");
    const key = await subtle.importKey("raw", bytes.subarray(0, 32), "AES-GCM", false, [
      "encrypt",
      "decrypt",
    ]);
    const index = await subtle.importKey(
      "raw",
      bytes.subarray(32),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const aad = (label: string) => text.encode("calendar-v1:" + owner + ":" + label);
    async function open(label: string, value: Sealed): Promise<unknown> {
      const iv = decode(value.iv);
      if (iv.length !== 12) throw Error("invalid local record");
      const result = await subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: aad(label) },
        key,
        decode(value.body),
      );
      return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(result));
    }
    async function seal(label: string, value: unknown): Promise<Sealed> {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const body = await subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: aad(label) },
        key,
        text.encode(JSON.stringify(value)),
      );
      return { sealed: 1, iv: encode(iv.buffer), body: encode(body) };
    }
    async function recordId(id: string) {
      return encode(await subtle.sign("HMAC", index, aad("event:" + id)));
    }
    return { seal, open, recordId };
  } finally {
    bytes.fill(0);
  }
}
