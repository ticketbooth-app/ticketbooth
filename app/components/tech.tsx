import { Code, WindowsLogo } from "@phosphor-icons/react/ssr";
import { siAndroid, siAngular, siApple, siAstro, siCplusplus, siDart, siDotnet, siElectron, siElixir, siExpo, siFlutter, siGo, siGodotengine, siGooglechrome, siJavascript, siKotlin, siLinux, siMacos, siMedusa, siNextdotjs, siNuxt, siOpenjdk, siPhp, siPython, siReact, siRuby, siRust, siSvelte, siSwift, siTauri, siTypescript, siUnity, siVuedotjs } from "simple-icons";

const ICONS: Record<string, { path: string }> = {
  Flutter: siFlutter, Swift: siSwift, Kotlin: siKotlin, Unity: siUnity, "React Native": siReact, Expo: siExpo, "Next.js": siNextdotjs,
  Medusa: siMedusa, TypeScript: siTypescript,
  Python: siPython, Go: siGo, Rust: siRust, Java: siOpenjdk, Ruby: siRuby, PHP: siPhp, ".NET": siDotnet, "C/C++": siCplusplus, Elixir: siElixir, Dart: siDart, JavaScript: siJavascript, Vue: siVuedotjs, Svelte: siSvelte, Angular: siAngular, Astro: siAstro, Electron: siElectron, Tauri: siTauri, Godot: siGodotengine, Nuxt: siNuxt, React: siReact,
  iOS: siApple, Android: siAndroid, macOS: siMacos, Linux: siLinux, Web: siGooglechrome,
};
export function TechIcon({ name, size = 14 }: { name: string; size?: number }) {
  if (name === "Windows") return <WindowsLogo size={size} weight="fill" role="img" aria-label={name}><title>{name}</title></WindowsLogo>;
  const icon = ICONS[name];
  if (!icon) return <Code size={size} aria-label={name} role="img"><title>{name}</title></Code>;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" role="img" aria-label={name}>
      <title>{name}</title>
      <path d={icon.path} />
    </svg>
  );
}

export function TechRow({ stack, platforms, labels }: { stack: string[]; platforms: string[]; labels?: boolean }) {
  return (
    <span className={labels ? "flex flex-wrap items-center gap-1.5" : "flex items-center gap-1.5"}>
      {stack.map((n) => <span key={n} className={labels ? "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs" : "inline-flex"}><TechIcon name={n} />{labels && n}</span>)}
      {stack.length > 0 && platforms.length > 0 && <span className="bg-border h-3 w-px" />}
      {platforms.map((n) => <span key={n} className={labels ? "text-muted-foreground inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs" : "text-muted-foreground inline-flex"}><TechIcon name={n} size={13} />{labels && n}</span>)}
    </span>
  );
}
