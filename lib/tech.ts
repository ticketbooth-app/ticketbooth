import { promises as fs } from "node:fs";
import path from "node:path";

const SKIP = /^(node_modules|build|Builds|dist|out|vendor|Pods|Library|Temp|Logs|Packages|coverage|reference|DerivedData|spikes|example|examples|target|venv|__pycache__|testdata|fixtures|\..*)$/;
const PLATFORM_DIRS: Record<string, string> = { ios: "iOS", android: "Android", macos: "macOS", web: "Web", windows: "Windows", linux: "Linux" };
const PLATFORMS = ["iOS", "Android", "Web", "macOS", "Windows", "Linux"];

/** A file name that identifies an ecosystem, and what to call it. */
const MANIFESTS: [RegExp, string][] = [
  [/^Cargo\.toml$/, "Rust"],
  [/^go\.mod$/, "Go"],
  [/^(pyproject\.toml|setup\.py|requirements\.txt|Pipfile)$/, "Python"],
  [/^Gemfile$|\.gemspec$/, "Ruby"],
  [/^composer\.json$/, "PHP"],
  [/\.(csproj|fsproj|sln)$/, ".NET"],
  [/^pom\.xml$/, "Java"],
  [/^mix\.exs$/, "Elixir"],
  [/^CMakeLists\.txt$/, "C/C++"],
  [/^project\.godot$/, "Godot"],
];
/** [package.json dependency, name, runs in a browser] */
const JS_FRAMEWORKS: [string, string, boolean][] = [
  ["next", "Next.js", true], ["nuxt", "Nuxt", true], ["@angular/core", "Angular", true], ["astro", "Astro", true],
  ["svelte", "Svelte", true], ["vue", "Vue", true], ["react-dom", "React", true], ["@medusajs/medusa", "Medusa", false],
  ["electron", "Electron", false], ["@tauri-apps/api", "Tauri", false],
];

/** Reads the manifest files a few levels deep to say what a project is built with. */
export async function detectTech(root: string) {
  const files: string[] = [];
  const dirs: string[] = [];
  async function walk(dir: string, depth: number) {
    if (depth > 3 || files.length > 5000) return;
    for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const rel = path.relative(root, path.join(dir, e.name)).split(path.sep).join("/");
      if (e.name.endsWith(".xcodeproj")) files.push(rel);
      else if (e.isDirectory()) {
        if (!SKIP.test(e.name)) { dirs.push(rel); await walk(path.join(dir, e.name), depth + 1); }
      } else if (e.isFile()) files.push(rel);
    }
  }
  await walk(root, 0);
  const read = (f: string) => fs.readFile(path.join(root, f), "utf8").catch(() => "");
  const named = (name: RegExp) => files.filter((f) => name.test(path.posix.basename(f)));
  const readAll = async (name: RegExp) => (await Promise.all(named(name).slice(0, 40).map(read))).join("\n");
  const stack = new Set<string>();
  const platforms = new Set<string>();

  const pubspecs = await readAll(/^pubspec\.yaml$/);
  const flutter = /sdk:\s*flutter/.test(pubspecs);
  const unity = dirs.some((d) => /(^|\/)ProjectSettings$/.test(d)) && dirs.some((d) => /(^|\/)Assets$/.test(d));
  const json = await readAll(/^package\.json$/);
  const uses = (name: string) => new RegExp(`"${name}"\\s*:`).test(json);
  const expo = uses("expo");
  const reactNative = expo || uses("react-native");
  const crossPlatform = flutter || unity || reactNative;

  if (flutter) stack.add("Flutter");
  else if (pubspecs) stack.add("Dart");
  if (unity) stack.add("Unity");
  if (reactNative) stack.add(expo ? "Expo" : "React Native");

  // Native only when no cross-platform framework owns the ios/ and android/ folders.
  if (!crossPlatform) {
    const xcode = named(/\.xcodeproj$/);
    const swiftPackage = await readAll(/^Package\.swift$/);
    // Beside an Xcode project, a package is a library of it, and often lists macOS only to run tests.
    const platformsFrom = xcode.length ? "" : swiftPackage;
    if (xcode.length || swiftPackage) {
      stack.add("Swift");
      const sdk = (await Promise.all(xcode.map((p) => read(`${p}/project.pbxproj`)))).join("\n");
      if (/SDKROOT = macosx/.test(sdk) || /\.macOS\(/.test(platformsFrom)) platforms.add("macOS");
      if (/SDKROOT = iphoneos/.test(sdk) || /\.iOS\(/.test(platformsFrom) || (xcode.length && !/SDKROOT = macosx/.test(sdk))) platforms.add("iOS");
    }
    const gradle = await readAll(/^(build|settings)\.gradle(\.kts)?$/);
    if (gradle) {
      const android = named(/^AndroidManifest\.xml$/).length > 0 || /com\.android\.(application|library)|android\s*\{/.test(gradle);
      stack.add(android || named(/\.kts?$/).length || /kotlin/i.test(gradle) ? "Kotlin" : "Java");
      if (android) platforms.add("Android");
    }
  }

  for (const [dependency, name, browser] of JS_FRAMEWORKS) {
    // React Native and Expo bring react-dom along for their web target.
    if (!uses(dependency) || (name === "React" && (reactNative || uses("next") || uses("astro")))) continue;
    stack.add(name);
    if (browser) platforms.add("Web");
  }
  if (uses("electron") || uses("@tauri-apps/api")) for (const p of ["macOS", "Windows", "Linux"]) platforms.add(p);
  // A Rails or Laravel repo often has a package.json only to build assets.
  // Mobile projects carry a Gemfile just to run fastlane or CocoaPods.
  const gems = [...(await readAll(/^Gemfile$/)).matchAll(/^\s*gem\s+["']([\w-]+)["']/gm)].map((m) => m[1]);
  const toolingOnly = gems.length > 0 && gems.every((g) => /^(fastlane|cocoapods|xcpretty|abbrev|logger|ostruct)/.test(g)) && !named(/\.gemspec$/).length;
  // Flutter and Unity generate C++ and C# project files of their own.
  const generated = (name: string) => crossPlatform && (name === "C/C++" || name === ".NET");
  for (const [pattern, name] of MANIFESTS) if (named(pattern).length && !generated(name) && !(name === "Ruby" && toolingOnly)) stack.add(name);
  if (!stack.size && json) stack.add(uses("typescript") || named(/^tsconfig\.json$/).length ? "TypeScript" : "JavaScript");

  if (crossPlatform) {
    for (const d of dirs) {
      const name = PLATFORM_DIRS[path.posix.basename(d)];
      if (name && d.split("/").length <= 3) platforms.add(name);
    }
  }
  return { stack: [...stack], platforms: PLATFORMS.filter((p) => platforms.has(p)) };
}
