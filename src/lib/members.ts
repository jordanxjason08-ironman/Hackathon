import { execFile } from "node:child_process";
import { createHmac, hkdfSync, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { contactKey, validateMember, type FormMode } from "./member-input";

// Python's built-in SQLite driver works on the Node 20 host. Only parameterized
// statements are accepted. Passwords and raw contact details never reach the helper.
const query = String.raw`
import json,os,sqlite3,sys
os.umask(0o077)
req=json.load(sys.stdin)
db=sqlite3.connect(sys.argv[1],timeout=2,isolation_level=None)
db.row_factory=sqlite3.Row
db.execute('BEGIN IMMEDIATE')
db.execute('CREATE TABLE IF NOT EXISTS members (uid TEXT PRIMARY KEY, nickname TEXT, contact TEXT UNIQUE, salt TEXT, digest TEXT, github INTEGER UNIQUE, handle TEXT, created INTEGER NOT NULL)')
db.execute('CREATE TABLE IF NOT EXISTS attempts (bucket TEXT PRIMARY KEY, hits INTEGER NOT NULL, until INTEGER NOT NULL)')
db.execute('CREATE INDEX IF NOT EXISTS attempt_expiry ON attempts(until)')
op=req['op']
now=req['now']
result={}
def member(where,param):
    row=db.execute('SELECT uid,nickname,github,handle FROM members WHERE '+where,(param,)).fetchone()
    return dict(row) if row else {}
if op=='check':
    db.execute('DELETE FROM attempts WHERE until<=?',(now,))
    for bucket,limit in req['buckets']:
        db.execute('INSERT INTO attempts VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1',(bucket,now+600))
        if db.execute('SELECT hits FROM attempts WHERE bucket=?',(bucket,)).fetchone()[0]>limit:
            result={'error':'limit'}
            break
    if not result:
        row=db.execute('SELECT * FROM members WHERE uid=?' if 'uid' in req else 'SELECT * FROM members WHERE contact=?',(req.get('uid',req.get('contact')),)).fetchone()
        result=dict(row) if row else {}
elif op=='register':
    try:
        db.execute('INSERT INTO members(uid,nickname,contact,salt,digest,created) VALUES(?,?,?,?,?,?)',(req['uid'],req['nickname'],req['contact'],req['salt'],req['digest'],now))
        result=member('uid=?',req['uid'])
    except sqlite3.IntegrityError:
        result={'error':'registration'}
elif op=='github':
    gh=req['github']
    existing=member('github=?',gh)
    if 'link' in req:
        target=member('uid=?',req['link'])
        if not target or (existing and existing['uid']!=req['link']) or target['github'] not in (None,gh):
            result={'error':'conflict'}
        else:
            db.execute('UPDATE members SET github=?,handle=? WHERE uid=?',(gh,req['handle'],req['link']))
    elif not existing:
        db.execute('INSERT INTO members(uid,github,handle,created) VALUES(?,?,?,?)',(req['uid'],gh,req['handle'],now))
    elif existing['handle']!=req['handle']:
        db.execute('UPDATE members SET handle=? WHERE github=?',(req['handle'],gh))
    if not result:
        result=member('github=?',gh)
else:
    raise ValueError()
db.commit()
print(json.dumps(result))
`;
type Row = {
  uid?: string;
  nickname?: string;
  github?: number;
  handle?: string;
  salt?: string;
  digest?: string;
  error?: string;
};
function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (e, out) =>
      e ? reject(e) : resolve(out),
    ),
  );
}
const uid = () => randomBytes(16).toString("hex");
export class Members {
  private readonly file: string;
  private readonly secret: Buffer;
  private running = 0;
  constructor(directory: string, keyFile: string) {
    if (!isAbsolute(directory) || !isAbsolute(keyFile)) throw Error("Missing member paths");
    mkdirSync(directory, { mode: 0o700, recursive: true });
    this.secret = readFileSync(/* turbopackIgnore: true */ keyFile);
    if (this.secret.length !== 32 || statSync(keyFile).mode & 0o077 || statSync(directory).mode & 0o077)
      throw Error("Invalid member storage");
    this.file = join(/* turbopackIgnore: true */ directory, "members.sqlite");
  }
  private key(input: string) {
    return createHmac("sha256", this.secret).update(input).digest("hex");
  }
  // Separate HKDF context from contact indexes and login rate limits.
  localKeys(member: string) {
    return hkdfSync("sha256", this.secret, Buffer.from("calendar-local-v1"), Buffer.from(member), 64);
  }
  private run(fields: Record<string, unknown>): Promise<Row> {
    return new Promise((resolve, reject) => {
      const child = execFile(
        "python3",
        ["-I", "-c", query, this.file],
        { timeout: 4500, maxBuffer: 8192 },
        (error, stdout) => {
          if (error) return reject(Error("Member database unavailable"));
          try {
            resolve(JSON.parse(stdout));
          } catch {
            reject(Error("Invalid member response"));
          }
        },
      );
      child.stdin!.on("error", () => {});
      child.stdin!.end(JSON.stringify({ ...fields, now: Math.floor(Date.now() / 1000) }));
    });
  }
  github(github: number, handle: string, link?: string) {
    return this.run({ op: "github", github, handle, link, uid: uid() });
  }
  async authenticate(req: Request, mode: FormMode, memberId?: string): Promise<Row> {
    if (
      req.headers.get("content-type")?.split(";")[0] !== "application/json" ||
      Number(req.headers.get("content-length")) > 4096
    )
      return { error: "input" };
    let input;
    try {
      const body = await req.text();
      if (body.length > 4096) return { error: "input" };
      const data = JSON.parse(body);
      if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        Object.keys(data).some(
          (k) => !["nickname", "contact", "password"].includes(k) || typeof data[k] !== "string",
        )
      )
        return { error: "input" };
      input = { nickname: data.nickname ?? "", contact: data.contact ?? "", password: data.password ?? "" };
    } catch {
      return { error: "input" };
    }
    const error = validateMember(mode, input);
    if (error) return { error };
    if (this.running >= 4) return { error: "busy" };
    this.running++;
    try {
      const contact = this.key("contact:" + contactKey(input.contact));
      const ip = this.key("network:" + (req.headers.get("x-real-ip") || "local"));
      const row = await this.run({
        op: "check",
        uid: memberId,
        contact,
        buckets: [
          [ip, 40],
          [this.key(mode + ":" + (memberId || contact)), mode === "register" ? 5 : 10],
        ],
      });
      if (row.error) return { error: row.error };
      const create = mode === "register";
      const salt = !create && row.salt ? row.salt : randomBytes(16).toString("hex");
      const digest = await derive(input.password, salt);
      if (create)
        return this.run({
          op: "register",
          uid: uid(),
          nickname: input.nickname.trim(),
          contact,
          salt,
          digest: digest.toString("hex"),
        });
      const expected = row.digest ? Buffer.from(row.digest, "hex") : Buffer.alloc(64);
      if (!timingSafeEqual(digest, expected) || !row.uid) return { error: "credentials" };
      return { uid: row.uid, nickname: row.nickname, github: row.github, handle: row.handle };
    } finally {
      this.running--;
    }
  }
}
