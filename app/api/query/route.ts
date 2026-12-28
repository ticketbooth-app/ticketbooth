import { query } from "../../../core/db.ts";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const result = query(params.get("sql") ?? "select * from projects");
  if ("error" in result) return Response.json(result, { status: 400 });
  if (params.get("format") !== "csv") {
    return Response.json({
      rows: result.rows.map((r) => Object.fromEntries(result.columns.map((c, i) => [c, r[i]]))),
      truncated: result.cut,
    });
  }
  // A leading =+-@ would run as a formula in a spreadsheet.
  const cell = (v: unknown) => `"${String(v ?? "").replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
  return new Response([result.columns, ...result.rows].map((r) => r.map(cell).join(",")).join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="ticketbooth.csv"' },
  });
}
