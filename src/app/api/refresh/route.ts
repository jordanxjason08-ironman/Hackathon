import { refreshAll } from "@/lib/pipeline";
import { acquireRefreshLock, RefreshBusyError } from "@/lib/refresh-lock";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

let running = false;

export async function POST() {
  if (running) {
    return Response.json({ error: "已有一次更新在进行" }, { status: 409 });
  }
  running = true;
  let lease: Awaited<ReturnType<typeof acquireRefreshLock>>;
  try { lease = await acquireRefreshLock(); }
  catch (error) {
    running = false;
    return Response.json({ error: error instanceof RefreshBusyError ? "已有更新或清理正在进行，请稍后重试。" : "暂时无法取得更新锁，原清单已保留，请稍后重试。" }, { status: error instanceof RefreshBusyError ? 409 : 503 });
  }
  const encoder = new TextEncoder();
  let connected = true;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (data: unknown) => {
        if (!connected) return;
        const chunk = encoder.encode(`data: ${JSON.stringify(data)}\n\n`);
        try {
          controller.enqueue(chunk);
        } catch {
          connected = false;
        }
      };
      try {
        send({ message: "正在全网搜索" });
        const cache = await lease.run(() => refreshAll((message) => send({ message })));
        send({ message: "更新完成", cache });
      } catch (error) {
        send({ error: error instanceof Error ? error.message : "更新失败" });
      } finally {
        await lease.release();
        running = false;
        if (connected) {
          connected = false;
          try {
            controller.close();
          } catch {
            // The client may have disconnected before close was delivered.
          }
        }
      }
    },
    cancel() {
      // Stop sending to this client; refreshAll still owns the background lock.
      connected = false;
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
