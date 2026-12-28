import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import YAML from "yaml";
import { HOME } from "./store.ts";

export const SETTINGS_FILE = path.join(HOME, "config.yaml");

/** How the web app presents itself. Every field is optional in config.yaml. */
export type Branding = {
  name: string;
  logo?: string; // image shown on light backgrounds
  logoDark?: string; // and on dark ones; falls back to `logo`
  icon?: string; // square image for the browser tab
  url?: string; // where the footer links to
  footer?: string; // line above the logo at the bottom of the sidebar
};
export type Settings = { branding: Branding; port: number };

export const DEFAULTS: Settings = { branding: { name: "Ticketbooth" }, port: 4321 };
export const IMAGE_TYPES: Record<string, string> = {
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon",
};

export const validPort = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0 && (n as number) < 65536;

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** A relative path is read from the ticketbooth home folder. Anything but an image is refused. */
function image(value: unknown, field: string, warn: (m: string) => void) {
  const given = text(value);
  if (!given) return undefined;
  const file = path.resolve(HOME, given.replace(/^~(?=$|[\\/])/, os.homedir()));
  if (!IMAGE_TYPES[path.extname(file).toLowerCase()]) return void warn(`branding.${field} must be an image (${Object.keys(IMAGE_TYPES).join(" ")})`);
  if (!fs.existsSync(file)) return void warn(`branding.${field}: no file at ${file}`);
  return file;
}

/** ~/.ticketbooth/config.yaml. A broken file falls back to the defaults, with a warning. */
export function readSettings(warn: (message: string) => void = (m) => console.warn(`${SETTINGS_FILE}: ${m}`)): Settings {
  if (!fs.existsSync(SETTINGS_FILE)) return DEFAULTS;
  let data: { branding?: Record<string, unknown>; port?: unknown };
  try {
    data = YAML.parse(fs.readFileSync(SETTINGS_FILE, "utf8")) ?? {};
  } catch (e) {
    warn(`not valid YAML, using the defaults (${(e as Error).message.split("\n")[0]})`);
    return DEFAULTS;
  }
  const b = data.branding ?? {};
  let url = text(b.url);
  if (url && !/^https?:\/\//i.test(url)) {
    warn("branding.url must start with http:// or https://");
    url = undefined;
  }
  if (data.port !== undefined && !validPort(data.port)) warn("port must be a number from 1 to 65535");
  return {
    branding: {
      name: text(b.name) ?? DEFAULTS.branding.name,
      logo: image(b.logo, "logo", warn),
      logoDark: image(b.logoDark, "logoDark", warn),
      icon: image(b.icon, "icon", warn),
      url,
      footer: text(b.footer),
    },
    port: validPort(data.port) ? data.port : DEFAULTS.port,
  };
}
