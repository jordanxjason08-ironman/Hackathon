import { readFileSync } from "node:fs";
import { readCache } from "@/lib/store";
import { destination, verified, type Support } from "@/lib/registration";
import { eventTitle } from "@/lib/calendar";
import { englishTitle } from "@/lib/english";
import { todayISO } from "@/lib/dates";
export const dynamic = "force-dynamic";
export function GET(req: Request) {
  const { events, updatedAt } = readCache();
  const today = todayISO();
  const id = new URL(req.url).searchParams.get("event");
  if (id !== null) {
    const event = events.find((e) => e.id === id);
    const url = event && destination(event, today);
    return Response.json(
      { url: url || null },
      { status: url ? 200 : 404, headers: { "Cache-Control": "no-store" } },
    );
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync("data/registration-checks.json", "utf8"));
  } catch {
    /* Missing verification always falls back to copy. */
  }
  const matches = verified(raw, updatedAt, events, today).map((m) => {
    const event = events.find((e) => e.id === m.id)!;
    return { ...m, title: eventTitle(event), english: englishTitle(event) };
  });
  return Response.json(
    {
      total: events.length,
      active: events.filter((e) => destination(e, today)).length,
      matches,
    } satisfies Support,
    { headers: { "Cache-Control": "no-store" } },
  );
}
