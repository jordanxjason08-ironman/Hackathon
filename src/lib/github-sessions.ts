import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { withRefreshLock } from "./refresh-lock";

export type Grant = { access: string; accessUntil: number; refresh?: string; until: number };
export type Session = {
  member?: string;
  nickname?: string;
  sync?: Grant;
  id: number;
  login: string;
  starred: boolean;
  expires: number;
  version: string;
};
export const syncSeconds = 90 * 86400;
const keyOf = (sid: string) => createHash("sha256").update(sid).digest("hex");

// Only opaque random session IDs reach cookies. Each record is encrypted and bound to its own ID.
export class GithubSessions {
  private readonly key: Buffer;
  constructor(
    private readonly directory: string,
    keyFile: string,
  ) {
    if (!isAbsolute(directory) || !isAbsolute(keyFile)) throw Error("Absolute session paths required");
    this.key = readFileSync(/* turbopackIgnore: true */ keyFile);
    if (this.key.length !== 32 || statSync(keyFile).mode & 0o077)
      throw Error("Invalid session key configuration");
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    if (statSync(directory).mode & 0o077) throw Error("Insecure session directory");
  }
  private path(sid: string) {
    return join(/* turbopackIgnore: true */ this.directory, keyOf(sid) + ".session");
  }
  get(sid: string): Session | undefined {
    if (!/^[\w-]{43}$/.test(sid)) return;
    const file = this.path(sid);
    let bytes: Buffer;
    try {
      bytes = readFileSync(/* turbopackIgnore: true */ file);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
      throw e;
    }
    return this.decrypt(bytes, keyOf(sid));
  }
  private decrypt(bytes: Buffer, hash: string): Session {
    const decipher = createDecipheriv("aes-256-gcm", this.key, bytes.subarray(0, 12));
    decipher.setAAD(Buffer.from(hash));
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(
      Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8"),
    );
  }
  set(sid: string, value: Session) {
    const iv = randomBytes(12),
      file = this.path(sid),
      tmp = file + "." + randomBytes(8).toString("hex");
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    cipher.setAAD(Buffer.from(keyOf(sid)));
    const data = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
    try {
      writeFileSync(tmp, Buffer.concat([iv, cipher.getAuthTag(), data]), {
        flag: "wx",
        mode: 0o600,
        flush: true,
      });
      renameSync(tmp, file);
    } finally {
      rmSync(tmp, { force: true });
    }
  }
  delete(sid: string) {
    rmSync(this.path(sid), { force: true });
  }
  async locked<T>(sid: string, fn: () => Promise<T>) {
    // Fixed lock buckets limit files. Kernel locks also cover overlapping deployment processes.
    return withRefreshLock(fn, join(this.directory, keyOf(sid).slice(0, 3) + ".lock"));
  }
  async sweep(now: number) {
    for (const name of readdirSync(this.directory)) {
      const match = /^([a-f0-9]{64})\.session(?:\.[a-f0-9]{16})?$/.exec(name);
      if (!match) continue;
      const path = join(this.directory, name);
      try {
        if (name.endsWith(".session")) {
          const bytes = readFileSync(/* turbopackIgnore: true */ path);
          const data = this.decrypt(bytes, match[1]);
          if (data.expires > now) continue;
          await withRefreshLock(
            async () => {
              if (readFileSync(path).equals(bytes)) rmSync(path, { force: true });
            },
            join(this.directory, match[1].slice(0, 3) + ".lock"),
          );
        } else if (statSync(path).mtimeMs < now - 3600000) rmSync(path, { force: true });
      } catch {
        /* Busy, concurrently removed or unreadable files are never used to authorize a request. */
      }
    }
  }
}
