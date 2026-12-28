import { promises as fs } from "node:fs";
import path from "node:path";

const SKIP = /^(node_modules|build|Builds|dist|out|vendor|Pods|Library|Temp|Logs|Packages|coverage|reference|DerivedData|test-results|\..*)$/;
const KINDS: [label: string, pattern: RegExp][] = [
  ["PRD", /prd|product[-_ ]?(spec|requirements)/i],
  ["Architecture", /(^|[-_ /])arch(itecture)?([-_ .]|$)|_arch\b|adr/i],
  ["UI spec", /ui[-_ ]?spec|design|ux|screens|onboarding|accessibility/i],
  ["Specs", /spec/i],
  ["Plans", /plan|roadmap|task|todo|pending|launch|release/i],
  ["Guides", /readme|claude|agents|contributing|guide|ops/i],
];
export const DOC_ORDER = [...KINDS.map(([k]) => k), "Other"];
export type DocFile = { path: string; kind: string; size: number };

/** Every document in the project. The doc viewer only serves paths from this list. */
export async function listDocs(root: string): Promise<DocFile[]> {
  const found: DocFile[] = [];
  async function walk(dir: string, depth: number) {
    if (depth > 4 || found.length >= 400) return;
    for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!SKIP.test(e.name)) await walk(full, depth + 1);
      } else if (e.isFile() && !e.name.startsWith(".") && /\.(md|mdx|pdf)$|^(prd|arch|ui_spec|readme|spec)[\w-]*\.txt$/i.test(e.name)) {
        const rel = path.relative(root, full).split(path.sep).join("/");
        // The file name decides first; a folder like docs/specs decides otherwise.
        const kind = KINDS.find(([, p]) => p.test(e.name))?.[0] ?? KINDS.find(([, p]) => p.test(rel))?.[0] ?? "Other";
        found.push({ path: rel, kind, size: (await fs.stat(full)).size });
      }
    }
  }
  await walk(root, 0);
  const depth = (d: DocFile) => d.path.split("/").length;
  return found.sort((a, b) => DOC_ORDER.indexOf(a.kind) - DOC_ORDER.indexOf(b.kind) || depth(a) - depth(b) || a.path.localeCompare(b.path));
}

const READ_LIMIT = 100_000;

/** One listed document's text. Anything not in the list, such as `../secrets`, is refused. */
export async function readDoc(root: string, wanted: string, offset = 0) {
  const doc = (await listDocs(root)).find((d) => d.path === wanted);
  if (!doc) throw new Error(`No document "${wanted}" in this project. Use list_documents`);
  if (doc.path.endsWith(".pdf")) throw new Error(`PDF text is not extracted. Read the file itself: ${path.join(root, doc.path)}`);
  const all = await fs.readFile(path.join(root, doc.path), "utf8");
  const end = offset + READ_LIMIT;
  return { path: doc.path, kind: doc.kind, text: all.slice(offset, end), nextOffset: end < all.length ? end : null };
}
