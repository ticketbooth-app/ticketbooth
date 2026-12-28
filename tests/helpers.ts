import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** Every test file gets its own ticketbooth home, so nothing touches the real one. */
export const TEMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "tb-test-")));
export const HOME = path.join(TEMP, "home");
process.env.TICKETBOOTH_HOME = HOME;
process.on("exit", () => fs.rmSync(TEMP, { recursive: true, force: true }));

export const CLI = path.join(import.meta.dirname, "..", "bin", "ticketbooth.ts");

export function folder(name: string, files: Record<string, string> = {}) {
  const dir = path.join(TEMP, name);
  fs.mkdirSync(dir, { recursive: true });
  write(dir, files);
  return dir;
}
export function write(dir: string, files: Record<string, string>) {
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  }
}
export function cli(args: string[], cwd = TEMP) {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8", env: process.env });
  return { code: r.status, out: r.stdout.trim(), err: r.stderr.trim() };
}
