import { folder, TEMP, write } from "./helpers.ts";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { findIcon } from "../lib/icons.ts";
import { detectTech } from "../lib/tech.ts";
import { isLocalHost } from "../lib/host.ts";

const { listDocs, projectInfo } = await import("../lib/info.ts");
const { cards, git, icon } = await import("../lib/data.ts");
const store = await import("../core/store.ts");

const pkg = (deps: Record<string, string>) => JSON.stringify({ dependencies: deps });
const CASES: [string, Record<string, string>, string[], string[]][] = [
  ["flutter", { "pubspec.yaml": "dependencies:\n  flutter:\n    sdk: flutter\n", "ios/a": "", "android/a": "", "linux/a": "" }, ["Flutter"], ["iOS", "Android", "Linux"]],
  ["dart", { "pubspec.yaml": "name: x\n" }, ["Dart"], []],
  ["unity", { "Assets/a": "", "ProjectSettings/a": "" }, ["Unity"], []],
  ["expo", { "package.json": pkg({ expo: "1", "react-dom": "1" }), "ios/a": "" }, ["Expo"], ["iOS"]],
  ["rn", { "package.json": pkg({ "react-native": "1" }) }, ["React Native"], []],
  ["next", { "package.json": pkg({ next: "1", "react-dom": "1" }) }, ["Next.js"], ["Web"]],
  ["react", { "package.json": pkg({ "react-dom": "1" }) }, ["React"], ["Web"]],
  ["vue", { "package.json": pkg({ vue: "1" }) }, ["Vue"], ["Web"]],
  ["electron", { "package.json": pkg({ electron: "1" }) }, ["Electron"], ["macOS", "Windows", "Linux"]],
  ["ts", { "package.json": pkg({}), "tsconfig.json": "{}" }, ["TypeScript"], []],
  ["js", { "package.json": pkg({}) }, ["JavaScript"], []],
  ["ios", { "App.xcodeproj/project.pbxproj": "SDKROOT = iphoneos;" }, ["Swift"], ["iOS"]],
  ["mac", { "App.xcodeproj/project.pbxproj": "SDKROOT = macosx;" }, ["Swift"], ["macOS"]],
  ["spm", { "Package.swift": "platforms: [.macOS(.v14)]" }, ["Swift"], ["macOS"]],
  ["android", { "app/build.gradle.kts": "plugins { id(\"com.android.application\") }" }, ["Kotlin"], ["Android"]],
  ["java", { "build.gradle": "plugins { id 'java' }" }, ["Java"], []],
  ["maven", { "pom.xml": "<project/>" }, ["Java"], []],
  ["rust", { "Cargo.toml": "[package]" }, ["Rust"], []],
  ["go", { "go.mod": "module x" }, ["Go"], []],
  ["python", { "pyproject.toml": "" }, ["Python"], []],
  ["ruby", { Gemfile: "" }, ["Ruby"], []],
  ["php", { "composer.json": "{}" }, ["PHP"], []],
  ["dotnet", { "App.csproj": "" }, [".NET"], []],
  ["elixir", { "mix.exs": "" }, ["Elixir"], []],
  ["cpp", { "CMakeLists.txt": "" }, ["C/C++"], []],
  ["godot", { "project.godot": "" }, ["Godot"], []],
  ["fastlane", { "pubspec.yaml": "sdk: flutter", "ios/Gemfile": "gem 'fastlane'\n", "windows/CMakeLists.txt": "" }, ["Flutter"], ["iOS", "Windows"]],
  ["rails", { Gemfile: "gem 'rails'\n" }, ["Ruby"], []],
  ["ios-lib", { "App.xcodeproj/project.pbxproj": "SDKROOT = iphoneos;", "Kit/Package.swift": "platforms: [.macOS(.v14)]" }, ["Swift"], ["iOS"]],
  ["plain", { "notes.md": "" }, [], []],
];

for (const [name, files, stack, platforms] of CASES) {
  test(`detects ${name}`, async () => assert.deepEqual(await detectTech(folder(`t-${name}`, files)), { stack, platforms }));
}

test("facts from manifests", async () => {
  const rust = await projectInfo(folder("i-rust", { "Cargo.toml": "[package]\nversion = \"2.0.0\"\ndescription = \"A crate\"\n[dependencies]\nserde = \"1\"\n" }));
  assert.deepEqual([rust.description, rust.facts, rust.dependencies], ["A crate", [["Version", "2.0.0"]], ["serde"]]);
  const py = await projectInfo(folder("i-py", { "pyproject.toml": "[project]\nversion = \"1.1\"\ndependencies = [\n  \"httpx>=1\",\n]\n", "requirements.txt": "rich\n" }));
  assert.deepEqual(py.dependencies, ["httpx", "rich"]);
  const go = await projectInfo(folder("i-go", { "go.mod": "module example.com/x\nrequire (\n\tgithub.com/a/b v1.0.0\n\tgithub.com/c/d v1.0.0 // indirect\n)\n" }));
  assert.deepEqual([go.facts, go.dependencies], [[["Go module", "example.com/x"]], ["github.com/a/b"]]);
  const other = await projectInfo(folder("i-other", { "composer.json": JSON.stringify({ require: { php: ">=8", "laravel/framework": "1" } }), Gemfile: "gem 'rails'\n", "package.json": "not json" }));
  assert.deepEqual(other.dependencies, ["laravel/framework", "rails"]);
  const mobile = await projectInfo(folder("i-mobile", {
    "pubspec.yaml": "version: 1.0.0+2\ndescription: A new Flutter project\ndependencies:\n  flutter:\n    sdk: flutter\n  bloc: ^1\n",
    "android/app/build.gradle": "applicationId \"com.x.app\"", "ios/Runner.xcodeproj/project.pbxproj": "PRODUCT_BUNDLE_IDENTIFIER = com.x.app.Tests;\nPRODUCT_BUNDLE_IDENTIFIER = com.x.app;\n",
    "README.md": "# Title\n\nA real description of what this app is for, long enough to count.\n",
  }));
  assert.match(mobile.description!, /real description/);
  assert.deepEqual(mobile.facts.map((f) => f[1]), ["1.0.0+2", "com.x.app", "com.x.app"]);
});

test("git facts never run a repository's own programs or show a token", async () => {
  const dir = folder("repo", { "a.txt": "a" });
  const run = (...args: string[]) => execFileSync("git", ["-C", dir, ...args], { stdio: "ignore" });
  run("init", "-b", "main");
  run("-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "--allow-empty", "-m", "first");
  run("remote", "add", "origin", "https://user:token@example.com/r.git");
  const marker = path.join(TEMP, "ran");
  write(dir, { "evil.sh": `#!/bin/sh\ntouch ${marker}\n` });
  fs.chmodSync(path.join(dir, "evil.sh"), 0o755);
  run("config", "core.fsmonitor", path.join(dir, "evil.sh"));
  const info = await projectInfo(dir);
  assert.equal(fs.existsSync(marker), false);
  assert.equal(Object.fromEntries(info.facts).Remote, "https://example.com/r.git");
  assert.equal(await git(folder("no-repo"), "log"), "");
});

test("documents and icons", async () => {
  const dir = folder("docs", { "PRD.md": "p", "docs/architecture.md": "a", "node_modules/x.md": "no", "notes/other.md": "o", "assets/icon.png": "png" });
  fs.symlinkSync(path.join(TEMP, "nothing"), path.join(dir, "icon.png"));
  assert.deepEqual((await listDocs(dir)).map((d) => [d.kind, d.path]), [["PRD", "PRD.md"], ["Architecture", "docs/architecture.md"], ["Other", "notes/other.md"]]);
  assert.equal(await findIcon(dir), path.join(dir, "assets/icon.png"));
  assert.equal(await icon(folder("no-icon")), null);
});

test("project cards", async () => {
  const dir = folder("card", { "go.mod": "module x" });
  store.init(dir, { key: "CARD" });
  store.createTicket("CARD", { title: "t" });
  const [card] = await cards("CARD");
  assert.deepEqual([card.total, card.done, card.stack, card.icon, card.last], [1, 0, ["Go"], false, ""]);
});

test("only local addresses are accepted", () => {
  for (const ok of ["localhost", "127.0.0.1:4321", "[::1]:80"]) assert.ok(isLocalHost(ok), ok);
  for (const bad of [null, "evil.test", "127.0.0.1.evil.test", "localhost.evil.test:4321", "192.168.1.2"]) assert.ok(!isLocalHost(bad), String(bad));
});
