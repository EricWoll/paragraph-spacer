import { clampGap, DEFAULT_OPTIONS, type Mode, type SpacingOptions } from "./spacing";

export type Theme = "system" | "light" | "dark";

export interface Settings extends SpacingOptions {
  /** Copy the result automatically after pasting or opening a file. */
  autoCopy: boolean;
  theme: Theme;
}

export const DEFAULT_SETTINGS: Settings = { ...DEFAULT_OPTIONS, autoCopy: false, theme: "system" };

export const SETTINGS_KEY = "paragraph-spacer:settings:v1";

const MODES: readonly Mode[] = ["lines", "smart"];
const THEMES: readonly Theme[] = ["system", "light", "dark"];

/** Saved settings, with anything missing or invalid replaced by its default. Never throws. */
export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const saved: unknown = JSON.parse(raw);
    if (typeof saved !== "object" || saved === null) return DEFAULT_SETTINGS;
    const s = saved as Record<string, unknown>;
    return {
      mode: MODES.find((m) => m === s.mode) ?? DEFAULT_SETTINGS.mode,
      gap: typeof s.gap === "number" ? clampGap(s.gap) : DEFAULT_SETTINGS.gap,
      trimLines: typeof s.trimLines === "boolean" ? s.trimLines : DEFAULT_SETTINGS.trimLines,
      autoCopy: typeof s.autoCopy === "boolean" ? s.autoCopy : DEFAULT_SETTINGS.autoCopy,
      theme: THEMES.find((t) => t === s.theme) ?? DEFAULT_SETTINGS.theme,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* storage blocked or full: the app simply doesn't remember */
  }
}
