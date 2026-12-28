"use client";

import { useTheme } from "next-themes";
import { Moon, Sun } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  // Both icons are rendered and CSS shows one, so the server does not need to know the theme.
  return (
    <Button variant="ghost" size="icon-sm" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")} aria-label="Switch light or dark theme">
      <Moon className="dark:hidden" /><Sun className="hidden dark:block" />
    </Button>
  );
}
