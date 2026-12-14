export type Mode = "lines" | "smart";

/** Blank lines placed between paragraphs. 0 means a single line break. */
export type Gap = number;
export const MIN_GAP = 0;
export const MAX_GAP = 10;
export const DEFAULT_GAP = 1;

/** Whole number within the allowed range; anything else falls back to the default. */
export function clampGap(value: number): Gap {
  return Number.isFinite(value) ? Math.min(MAX_GAP, Math.max(MIN_GAP, Math.round(value))) : DEFAULT_GAP;
}

export interface SpacingOptions {
  /**
   * "lines": every non-empty line is its own paragraph.
   * "smart": lines that are only wrapped (hard line breaks inside a paragraph) are joined back together.
   */
  mode: Mode;
  gap: Gap;
  /** Trim spaces around each line. */
  trimLines: boolean;
}

export const DEFAULT_OPTIONS: SpacingOptions = { mode: "lines", gap: DEFAULT_GAP, trimLines: true };

export interface Stats {
  chars: number;
  words: number;
  /** Non-empty lines. */
  lines: number;
}

export interface SpacingResult {
  output: string;
  input: Stats;
  result: Stats;
}

const LINE_BREAK = /\r\n|\r|\n/;
/** "- item", "* item", "• item", "1. item", "2) item", "(a) item" */
const LIST_ITEM = /^(?:[-*•+]\s+|\d{1,3}[.)]\s+|\([a-z0-9]{1,3}\)\s+)/i;
const SENTENCE_END = /[.!?…:;]["'”’)\]»]*$/;

function isSpace(code: number): boolean {
  return code === 32 || (code >= 9 && code <= 13) || code === 160 || code === 0x2028 || code === 0x2029 || code === 0xfeff;
}

/** Characters, words and non-empty lines, in a single pass. */
export function analyze(text: string): Stats {
  let words = 0;
  let lines = 0;
  let inWord = false;
  let lineHasText = false;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 10 || code === 13) {
      if (lineHasText) lines++;
      lineHasText = false;
      inWord = false;
    } else if (isSpace(code)) {
      inWord = false;
    } else {
      lineHasText = true;
      if (!inWord) {
        words++;
        inWord = true;
      }
    }
  }
  if (lineHasText) lines++;
  return { chars: text.length, words, lines };
}

/** Wrap width of the text: the 90th percentile of line lengths, so a stray long line doesn't skew it. */
function wrapWidth(lines: string[]): number {
  const lengths = lines.filter((l) => l !== "").map((l) => l.length);
  if (lengths.length === 0) return 0;
  lengths.sort((a, b) => a - b);
  return lengths[Math.min(lengths.length - 1, Math.floor(lengths.length * 0.9))];
}

/** Does the paragraph carry on from `line` to `next`? Only used by smart mode. */
function continues(line: string, next: string, width: number): boolean {
  if (LIST_ITEM.test(next)) return false;
  // A clearly short line is the end of a paragraph (or a heading).
  if (line.length < width * 0.5) return false;
  // A finished sentence on a line that stops before the wrap width ends the paragraph.
  if (SENTENCE_END.test(line) && line.length < width * 0.92) return false;
  return true;
}

function smartParagraphs(lines: string[]): string[] {
  const width = wrapWidth(lines);
  const paragraphs: string[] = [];
  let current: string | null = null;
  let previous = "";

  for (const line of lines) {
    if (line === "") {
      // An existing blank line is always a paragraph break.
      if (current !== null) paragraphs.push(current);
      current = null;
      continue;
    }
    if (current === null) {
      current = line;
    } else if (continues(previous, line, width)) {
      // "well-" + "known" => "well-known": no space after a hyphen that ends a line.
      current += /\p{L}-$/u.test(previous) ? line.trimStart() : " " + line.trimStart();
    } else {
      paragraphs.push(current);
      current = line;
    }
    previous = line;
  }
  if (current !== null) paragraphs.push(current);
  return paragraphs;
}

export function spaceParagraphs(input: string, options: Partial<SpacingOptions> = {}): string {
  if (!input) return "";
  const { mode, trimLines } = { ...DEFAULT_OPTIONS, ...options };
  const gap = clampGap(options.gap ?? DEFAULT_GAP);

  const rawLines = input.split(LINE_BREAK);
  const lines = rawLines.map((l) => (trimLines ? l.trim() : l.trimEnd()));
  // Whitespace-only lines are blank.
  for (let i = 0; i < lines.length; i++) if (lines[i].trim() === "") lines[i] = "";

  const paragraphs = mode === "smart" ? smartParagraphs(lines) : lines.filter((l) => l !== "");
  return paragraphs.join("\n".repeat(gap + 1));
}

export function processText(input: string, options: Partial<SpacingOptions> = {}): SpacingResult {
  const output = spaceParagraphs(input, options);
  return { output, input: analyze(input), result: analyze(output) };
}

export function countParagraphs(text: string): number {
  return analyze(text).lines;
}
