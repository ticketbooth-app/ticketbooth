"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Database, SquaresFour } from "@phosphor-icons/react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarInput, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem,
} from "@/components/ui/sidebar";
import { Palette } from "./palette";
import { ThemeToggle } from "./theme";

export type Brand = { name: string; url?: string; footer?: string; logo: boolean };

/** The configured logo, in the version that suits the theme. */
function Logo({ height }: { height: number }) {
  return (["light", "dark"] as const).map((mode) => (
    // eslint-disable-next-line @next/next/no-img-element -- local file
    <img key={mode} src={`/brand/${mode}`} alt="" style={{ height }} className={mode === "light" ? "w-auto max-w-32 dark:hidden" : "hidden w-auto max-w-32 dark:block"} />
  ));
}

export type SideProject = { key: string; name: string; open: number; icon: boolean };

export function AppSidebar({ projects, brand }: { projects: SideProject[]; brand: Brand }) {
  const path = usePathname();
  const [q, setQ] = useState("");
  const current = path.match(/^\/(?:p|t)\/([^/-]+)/)?.[1];
  const item = (href: string, on: boolean, children: React.ReactNode) => (
    <SidebarMenuButton asChild isActive={on}>
      <Link href={href} aria-current={on ? "page" : undefined} prefetch={false}>{children}</Link>
    </SidebarMenuButton>
  );
  return (
    <Sidebar>
      <SidebarHeader className="gap-3 p-3">
        <div className="flex items-center justify-between">
          <Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label={`${brand.name} home`}>
            {brand.logo && <Logo height={18} />}
            <span className={brand.logo ? "truncate border-l pl-2.5 text-sm font-semibold" : "font-heading truncate text-base font-semibold"}>{brand.name}</span>
          </Link>
          <ThemeToggle />
        </div>
        <Palette projects={projects.map(({ key, name }) => ({ key, name }))} />
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarMenu>
            <SidebarMenuItem>{item("/", path === "/", <><SquaresFour /> All projects</>)}</SidebarMenuItem>
            <SidebarMenuItem>{item("/query", path === "/query", <><Database /> Query</>)}</SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup>
          <SidebarGroupLabel>Projects</SidebarGroupLabel>
          <SidebarGroupContent className="flex flex-col gap-2">
            <SidebarInput type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a project" aria-label="Find a project" />
            <SidebarMenu>
              {projects.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())).map((p) => (
                <SidebarMenuItem key={p.key}>
                  {item(`/p/${p.key}`, current === p.key, <>
                    {p.icon
                      // eslint-disable-next-line @next/next/no-img-element -- local file
                      ? <img src={`/icon/${p.key}`} alt="" width={18} height={18} loading="lazy" className="size-[18px] rounded-md" />
                      : <span aria-hidden className="bg-muted text-muted-foreground grid size-[18px] shrink-0 place-items-center rounded-md text-[10px] font-semibold">{p.name[0]}</span>}
                    <span>{p.name}</span>
                  </>)}
                  <SidebarMenuBadge className="text-muted-foreground font-normal">{p.open}</SidebarMenuBadge>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      {(brand.footer || brand.url) && (
        <SidebarFooter className="items-center pb-3">
          {(() => {
            const signature = (
              <span className="text-muted-foreground flex flex-col items-center gap-1 text-[10px] leading-none">
                {brand.footer && <span>{brand.footer}</span>}
                {brand.logo ? <Logo height={14} /> : <span className="font-semibold">{brand.name}</span>}
              </span>
            );
            return brand.url ? <a href={brand.url} rel="noreferrer">{signature}</a> : signature;
          })()}
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
