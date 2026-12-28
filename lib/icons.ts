import { promises as fs } from "node:fs";
import path from "node:path";

const SKIP = /^(node_modules|build|Builds|dist|out|vendor|Pods|Library|Temp|Logs|Packages|coverage|reference|DerivedData|spikes|storybook.*|Watch)$/;

// Best first. Source artwork beats generated platform icons, which beat favicons.
const RULES = [
  /(assets\/branding\/icon|brand\/[^/]*app[-_]icon[^/]*|app[-_]icon[-_]1024|assets\/icon\/app_icon)\.png$/i,
  /AppIcon\.appiconset\/[^/]+\.png$/,
  /src\/main\/ic_launcher-playstore\.png$/,
  /(Assets\/[^/]+\/Icon|Tools\/icon\/icon|assets\/images\/icon|assets\/icon|docs\/store\/icon)\.png$/,
  /(^|\/)(app\/icon|icon)\.(svg|png)$/,
  /src\/main\/res\/mipmap-xxxhdpi\/ic_launcher\.png$/,
  /(web\/icons\/Icon-192\.png|(public|web)\/favicon\.(svg|png|ico))$/i,
];

export async function findIcon(root: string) {
  let best: { rank: number; size: number; file: string } | undefined;
  async function walk(dir: string, depth: number) {
    if (depth > 8) return;
    for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (e.name.startsWith(".") || e.isSymbolicLink()) continue;
      const file = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP.test(e.name)) await walk(file, depth + 1);
        continue;
      }
      const rel = path.relative(root, file).split(path.sep).join("/");
      if (/(^|\/)(Art|staging|development|design)\//i.test(rel) || /dark|tinted/i.test(e.name)) continue;
      const rank = RULES.findIndex((r) => r.test(rel));
      if (rank < 0 || (best && rank > best.rank)) continue;
      if (!e.isFile()) continue;
      const size = (await fs.stat(file)).size;
      if (!best || rank < best.rank || size > best.size) best = { rank, size, file };
    }
  }
  await walk(root, 0);
  return best?.file ?? null;
}
