import { CLI, cli, folder, HOME, write } from "../helpers.ts";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { after, before, test } from "node:test";

/* Needs a build (pnpm build). Starts the real server on a spare port with a throwaway home. */
const PORT = 4400 + Math.floor(Math.random() * 500);
let server: ReturnType<typeof spawn>;

const get = (path: string, headers: Record<string, string> = {}) =>
  new Promise<{ status: number; body: string; headers: http.IncomingHttpHeaders }>((resolve, reject) => {
    http.get({ host: "127.0.0.1", port: PORT, path, headers }, (res) => {
      let body = "";
      res.on("data", (d) => (body += d));
      res.on("end", () => resolve({ status: res.statusCode!, body, headers: res.headers }));
    }).on("error", reject);
  });

before(async () => {
  const dir = folder("web", { "README.md": "# Web\n\nA project used to check that every page renders properly.\n", "go.mod": "module web", "icon.svg": "<svg/>" });
  cli(["init", "--key", "WEB", "--name", "Web project"], dir);
  cli(["create", "First ticket", "--tags", "card-label"], dir);
  cli(["create", "Second ticket"], dir);
  cli(["link", "WEB-2", "depends on", "WEB-1"], dir);
  write(HOME, { "brand.svg": "<svg/>", "config.yaml": "branding:\n  name: Acme Boards\n  logo: brand.svg\n  footer: Made by Acme\n  url: https://acme.test\n" });
  server = spawn(process.execPath, [CLI, "serve", "--port", String(PORT)], { stdio: "ignore", env: process.env });
  for (let i = 0; i < 100; i++) {
    if (await get("/").then((r) => r.status === 200, () => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("The server did not start");
});
after(() => server.kill("SIGTERM"));

test("every page renders", async () => {
  for (const [path, expected] of [
    ["/", "Web project"], ["/p/WEB", "First ticket"], ["/p/WEB/backlog", "Second ticket"], ["/p/WEB/list", "WEB-1"], ["/p/WEB/summary", "Web project"],
    ["/p/WEB/info", "every page renders"], ["/p/WEB/doc?path=README.md", "every page renders"], ["/p/WEB/workflow", "To Do"],
    ["/t/WEB-1", "is depended on by"], ["/query", "Closest to done"],
  ]) {
    const r = await get(path);
    assert.equal(r.status, 200, path);
    assert.ok(r.body.includes(expected), `${path} shows ${expected}`);
  }
});

test("board cards show labels", async () => {
  assert.ok((await get("/p/WEB")).body.includes('title="card-label"'));
});

test("branding comes from config.yaml", async () => {
  const home = await get("/");
  for (const text of ["Acme Boards", "Made by Acme", "https://acme.test", "/brand/light"]) assert.ok(home.body.includes(text), text);
  assert.equal((await get("/brand/dark")).headers["content-type"], "image/svg+xml");
  assert.equal((await get("/brand/icon")).status, 404);
  assert.equal((await get("/brand/other")).status, 404);
});

test("data routes", async () => {
  assert.equal(JSON.parse((await get("/api/query?sql=select%201%20a")).body).rows[0].a, 1);
  assert.equal((await get("/api/query?sql=select%20'=1'%20a&format=csv")).body, "\"a\"\n\"'=1\"");
  assert.equal((await get("/api/query?sql=drop")).status, 400);
  assert.ok((await get("/api/db")).body.startsWith("SQLite format 3"));
  assert.equal((await get("/icon/WEB")).status, 200);
  assert.equal((await get("/icon/NOPE")).status, 404);
});

test("other sites cannot get in", async () => {
  assert.equal((await get("/", { host: "evil.test" })).status, 403);
  assert.equal((await get("/api/db", { host: `evil.test:${PORT}` })).status, 403);
  assert.equal((await get("/api/db", { "sec-fetch-site": "cross-site" })).status, 403);
  assert.match(String((await get("/")).headers["content-security-policy"]), /img-src 'self'/);
});

test("a server for one folder shows only that project", async () => {
  const solo = folder("solo", { ".ticketbooth/config.json": JSON.stringify({ project: { key: "SOLO", name: "Solo" } }) });
  // Run from anywhere, with the usual port busy or not: it picks a free one and says so.
  const child = spawn(process.execPath, [CLI, solo, "--port", String(PORT + 1)], { stdio: "ignore", env: process.env });
  try {
    const at = (path: string) => new Promise<{ status: number; location?: string; body: string }>((resolve, reject) => {
      http.get({ host: "127.0.0.1", port: PORT + 1, path }, (res) => {
        let body = "";
        res.on("data", (d) => (body += d));
        res.on("end", () => resolve({ status: res.statusCode!, location: res.headers.location, body }));
      }).on("error", reject);
    });
    let home;
    for (let i = 0; i < 100 && !home; i++) {
      home = await at("/").catch(() => undefined);
      if (!home) await new Promise((r) => setTimeout(r, 200));
    }
    assert.ok(home);
    assert.ok(home.location === "/p/SOLO" || home.body.includes("/p/SOLO"), "home goes straight to the project");
    const page = await at("/p/SOLO/info");
    assert.equal(page.status, 200);
    assert.ok(!page.body.includes("Remove project") && !page.body.includes("Web project"));
    assert.ok((await get("/")).body.includes("Web project"), "the other server is unaffected");
  } finally {
    child.kill("SIGTERM");
  }
});

test("starting it again reuses the running server", () => {
  const again = cli(["serve", "--port", String(PORT)]);
  assert.equal(again.code, 0, again.err);
  assert.match(again.out, /already running/);
});

test("open pages are told when a ticket changes on disk", async () => {
  const events: string[] = [];
  const stream = http.get({ host: "127.0.0.1", port: PORT, path: "/api/events" }, (res) => {
    assert.match(res.headers["content-type"]!, /event-stream/);
    res.on("data", (d) => events.push(String(d)));
  });
  try {
    await new Promise((r) => setTimeout(r, 800));
    const added = cli(["create", "Appears live", "--project", "WEB"]);
    assert.equal(added.code, 0, added.err);
    for (let i = 0; i < 100 && !events.join("").includes("Appears live"); i++) await new Promise((r) => setTimeout(r, 100));
    assert.match(events.join(""), /Appears live","kind":"created"/);
  } finally {
    stream.destroy();
  }
});
