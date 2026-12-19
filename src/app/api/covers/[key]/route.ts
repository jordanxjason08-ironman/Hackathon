import { readFile } from "node:fs/promises";
import path from "node:path";
import { isCoverKey } from "@/lib/covers";

export async function GET(_request: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const missing = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  if (!isCoverKey(key)) return missing();
  try {
    const file = path.join(/* turbopackIgnore: true */ process.cwd(), "data", "covers", key + ".webp");
    const image = await readFile(file);
    return new Response(new Uint8Array(image), { headers: {
      "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    } });
  } catch {
    return missing();
  }
}
