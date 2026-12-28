import { promises as fs } from "node:fs";
import path from "node:path";
import { IMAGE_TYPES, readSettings } from "../../../core/settings.ts";

export const dynamic = "force-dynamic";

/** Serves the images named in config.yaml, and nothing else. */
export async function GET(_: Request, { params }: { params: Promise<{ mode: string }> }) {
  const { mode } = await params;
  const { logo, logoDark, icon } = readSettings().branding;
  const file = { light: logo ?? logoDark, dark: logoDark ?? logo, icon }[mode];
  if (!file) return new Response("No image", { status: 404 });
  return new Response(new Uint8Array(await fs.readFile(file)), {
    headers: {
      "Content-Type": IMAGE_TYPES[path.extname(file).toLowerCase()],
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "Cache-Control": "no-cache",
    },
  });
}
