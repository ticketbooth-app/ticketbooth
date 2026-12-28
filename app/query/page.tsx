import Link from "next/link";
import { DownloadSimple, Play } from "@phosphor-icons/react/ssr";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { query, SCHEMA } from "../../core/db.ts";

export const dynamic = "force-dynamic";

const EXAMPLES: [label: string, sql: string][] = [
  ["Closest to done", "select p.name, sum(t.category = 'done') done, count(*) total, 100 * sum(t.category = 'done') / count(*) percent from tickets t join projects p on p.key = t.project where t.type != 'Epic' group by p.key order by percent desc"],
  ["Open launch tickets", "select id, feature, title from tickets where category != 'done' and id in (select ticket from tags where tag = 'release')"],
  ["In progress", "select id, title, assignee, updated from tickets where status = 'In Progress' and type != 'Epic' order by updated desc"],
  ["Open by tag", "select tag, count(*) open from tags join tickets on tickets.id = tags.ticket where category != 'done' group by tag order by open desc"],
  ["By project type", "select p.type, count(*) tickets, sum(t.category != 'done') open from tickets t join projects p on p.key = t.project where t.type != 'Epic' group by p.type"],
];

export default async function QueryPage({ searchParams }: { searchParams: Promise<{ sql?: string }> }) {
  const sql = (await searchParams).sql ?? EXAMPLES[0][1];
  const result = query(sql);
  const q = `?sql=${encodeURIComponent(sql)}`;

  const downloads = [[`/api/query${q}&format=csv`, "CSV"], [`/api/query${q}`, "JSON"], ["/api/db", "SQLite file"]];

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Query</h1>
        <p className="text-muted-foreground">Read-only SQL over every ticket, kept in step with the YAML files.</p>
      </header>
      <div className="flex flex-wrap gap-2">
        {EXAMPLES.map(([label, s]) => (
          <Button key={label} asChild variant={s === sql ? "secondary" : "ghost"} size="sm"><Link href={`/query?sql=${encodeURIComponent(s)}`} prefetch={false}>{label}</Link></Button>
        ))}
      </div>
      <Card size="sm" key={sql}>
        <CardContent>
          <form method="get" className="flex flex-col gap-3">
            <Textarea name="sql" rows={5} defaultValue={sql} spellCheck={false} aria-label="SQL query" className="font-mono text-[13px]" />
            <div className="flex flex-wrap gap-2">
              <Button><Play data-icon="inline-start" weight="fill" /> Run</Button>
              {downloads.map(([href, label]) => <Button key={label} asChild variant="outline"><a href={href}><DownloadSimple data-icon="inline-start" /> {label}</a></Button>)}
            </div>
            <p className="text-muted-foreground text-xs">{Object.entries(SCHEMA).map(([t, c]) => <span key={t}><b>{t}</b> ({c})<br /></span>)}</p>
          </form>
        </CardContent>
      </Card>
      {"error" in result ? (
        <p className="text-destructive" role="alert">{result.error}</p>
      ) : (
        <Card size="sm">
          <CardContent>
            <p className="text-muted-foreground mb-2 text-xs">{result.rows.length} rows{result.cut && " (cut off here)"}</p>
            <Table>
              <TableHeader><TableRow>{result.columns.map((c, i) => <TableHead key={i}>{c}</TableHead>)}</TableRow></TableHeader>
              <TableBody>
                {result.rows.map((r, i) => <TableRow key={i}>{r.map((v, j) => <TableCell key={j} className="whitespace-normal">{v ?? "—"}</TableCell>)}</TableRow>)}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
