import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** The installed package's folder, whether this runs from source or from dist/. */
export function packageRoot(from = path.dirname(fileURLToPath(import.meta.url))): string {
  for (let dir = from; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "package.json"))) return dir;
    if (dir === path.dirname(dir)) throw new Error("Cannot find the ticketbooth package folder");
  }
}
export const version = (): string => JSON.parse(fs.readFileSync(path.join(packageRoot(), "package.json"), "utf8")).version;
