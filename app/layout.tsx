import type { Metadata } from "next";
import { JetBrains_Mono, Nunito_Sans, Oxanium } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { icon } from "@/lib/data";
import { cn } from "@/lib/utils";
import { rows } from "../core/db.ts";
import { readSettings } from "../core/settings.ts";
import { Live } from "./components/live";
import { AppSidebar, type SideProject } from "./components/sidebar";
import "./globals.css";

const heading = Nunito_Sans({ subsets: ["latin"], variable: "--font-heading" });
const sans = Oxanium({ subsets: ["latin"], variable: "--font-sans" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-code" });

export function generateMetadata(): Metadata {
  const { name, icon } = readSettings().branding;
  return { title: name, icons: icon ? "/brand/icon" : "/favicon.svg" };
}
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const list = rows<Omit<SideProject, "icon"> & { path: string }>(
    `select p.key, p.name, p.path, coalesce(sum(t.category != 'done'), 0) open
     from projects p left join tickets t on t.project = p.key and t.type != 'Epic' group by p.key order by p.name collate nocase`,
  );
  const projects = await Promise.all(list.map(async ({ path, ...p }) => ({ ...p, icon: (await icon(path)) !== null })));
  const { branding } = readSettings();
  const brand = {
    name: branding.name, url: branding.url, footer: branding.footer,
    logo: !!(branding.logo ?? branding.logoDark), // paths stay on the server
  };
  return (
    <html lang="en" className={cn(sans.variable, heading.variable, mono.variable, "font-sans antialiased")} suppressHydrationWarning>
      <body>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <TooltipProvider>
            <SidebarProvider>
              <AppSidebar projects={projects} brand={brand} />
              <SidebarInset className="min-w-0">
                <SidebarTrigger className="m-2 md:hidden" />
                <div className="min-w-0 px-4 pb-20 md:px-10 md:pt-8">{children}</div>
              </SidebarInset>
            </SidebarProvider>
            <Toaster position="bottom-center" />
            <Live />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
