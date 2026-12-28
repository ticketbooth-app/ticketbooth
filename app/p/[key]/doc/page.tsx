import { promises as fs } from "node:fs";
import path from "node:path";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "@phosphor-icons/react/ssr";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { listDocs } from "@/lib/info";
import { loadProject } from "@/lib/project";
import { Markdown } from "../../../components/markdown";

export const dynamic = "force-dynamic";

export default async function DocPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ path?: string }> }) {
  const { key } = await params;
  const { path: wanted } = await searchParams;
  const { path: dir } = loadProject(key);
  const docs = await listDocs(dir);
  const doc = docs.find((d) => d.path === wanted);
  if (!doc) notFound();
  const pdf = doc.path.endsWith(".pdf");
  const text = pdf ? "" : (await fs.readFile(path.join(dir, doc.path), "utf8")).slice(0, 400_000);
  const href = (p: string) => `/p/${key}/doc?path=${encodeURIComponent(p)}`;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <nav aria-label="Documents" className="flex max-h-48 flex-col gap-0.5 overflow-y-auto lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)]">
        <Button asChild variant="ghost" size="sm" className="text-muted-foreground shrink-0 justify-start"><Link href={`/p/${key}/info`}><ArrowLeft data-icon="inline-start" /> Project info</Link></Button>
        {docs.map((d) => (
          <Button key={d.path} asChild variant={d.path === doc.path ? "secondary" : "ghost"} size="sm" className="shrink-0 justify-start text-xs">
            <Link href={href(d.path)} prefetch={false} title={d.path}><span className="truncate">{d.path}</span></Link>
          </Button>
        ))}
      </nav>
      <Card>
        <CardContent className="max-w-3xl">
          <p className="text-muted-foreground mb-4 text-xs">{doc.kind} · {doc.path}</p>
          {pdf ? <p>PDF files are not previewed. Open it from <code className="font-mono text-xs">{path.join(dir, doc.path)}</code>.</p> : <Markdown text={text} />}
        </CardContent>
      </Card>
    </div>
  );
}
