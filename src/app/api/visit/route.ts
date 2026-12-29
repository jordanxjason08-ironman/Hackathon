import { acceptAction, appendAction } from "@/lib/calendar-actions";
import { randomUUID } from "node:crypto";
import { acceptVisit, appendVisit } from "@/lib/analytics";

export const dynamic = "force-dynamic";

const MAX_BYTES = 1024;

export async function POST(request: Request) {
  const invalid = (status: number) => Response.json({ ok: false }, { status });
  if (request.headers.get("sec-fetch-site") === "cross-site") return invalid(403);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return invalid(415);
  if (Number(request.headers.get("content-length")) > MAX_BYTES) return invalid(413);
  const reader = request.body?.getReader();
  if (!reader) return invalid(400);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  let body: unknown;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) {
        void reader.cancel().catch(() => {});
        return invalid(413);
      }
      chunks.push(value);
    }
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return invalid(400);
  }
  try {
    const action = acceptAction(body);
    if (action) {
      appendAction(action);
      return Response.json({ ok: true });
    }
    const row = acceptVisit(body, request.headers.get("user-agent"));
    if (!row) return invalid(400);
    appendVisit(row);
    return Response.json({ ok: true });
  } catch {
    const issue = randomUUID();
    console.error("无法保存访问统计", { issue });
    return Response.json({ ok: false, issue }, { status: 503 });
  }
}
