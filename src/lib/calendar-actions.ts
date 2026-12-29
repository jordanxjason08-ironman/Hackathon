import fs from "node:fs";
import path from "node:path";

export type CalendarAction = "apply" | "follow" | "starClick" | "signupPrompt";

export function acceptAction(input: unknown) {
  if (!input || typeof input !== "object" || Object.keys(input).length !== 2) return null;
  const { kind, vid, eventId } = input as Record<string, unknown>;
  if (kind === "signupPrompt") {
    if (typeof eventId !== "string" || !/^[a-f0-9]{32}$/.test(eventId)) return null;
    return { kind, eventId, t: new Date().toISOString() };
  }
  if (kind !== "apply" && kind !== "follow" && kind !== "starClick") return null;
  if (typeof vid !== "string" || !/^[a-f0-9]{32}$/.test(vid)) return null;
  return { kind, vid, t: new Date().toISOString() };
}

export function appendAction(row: NonNullable<ReturnType<typeof acceptAction>>) {
  const file = path.join(process.cwd(), "data", "actions.jsonl");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(row) + "\n", { mode: 0o600 });
}
