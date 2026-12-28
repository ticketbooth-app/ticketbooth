import { promises as fs } from "node:fs";
import path from "node:path";
import { projects } from "../../../core/store.ts";
import { icon } from "@/lib/data";

const TYPES: Record<string, string> = { ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const found = projects().find((p) => p.config.project.key === id);
  const file = found && (await icon(found.path));
  if (!file) return new Response("No icon", { status: 404 });
  return new Response(new Uint8Array(await fs.readFile(file)), {
    headers: {
      "Content-Type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "Cache-Control": "max-age=3600",
    },
  });
}
