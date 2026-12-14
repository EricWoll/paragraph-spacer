import { useEffect, useState } from "react";
import type { Theme } from "@/lib/settings";

const query = () => window.matchMedia("(prefers-color-scheme: dark)");

/** Applies the theme to <html> (class "dark") and returns the theme actually in effect. */
export function useTheme(theme: Theme): "light" | "dark" {
  const [systemDark, setSystemDark] = useState(() => query().matches);

  useEffect(() => {
    const media = query();
    const update = () => setSystemDark(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const resolved = theme === "system" ? (systemDark ? "dark" : "light") : theme;

  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolved === "dark");
  }, [resolved]);

  return resolved;
}
