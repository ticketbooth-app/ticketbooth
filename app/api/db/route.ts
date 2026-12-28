import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { sync } from "../../../core/db.ts";

export const dynamic = "force-dynamic";

export async function GET() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ticketbooth-"));
  const file = path.join(dir, "ticketbooth.db");
  const db = sync();
  try {
    db.prepare("vacuum into ?").run(file);
    return new Response(new Uint8Array(await fs.readFile(file)), {
      headers: { "Content-Type": "application/vnd.sqlite3", "Content-Disposition": 'attachment; filename="ticketbooth.db"' },
    });
  } finally {
    db.close();
    await fs.rm(dir, { recursive: true, force: true });
  }
}
