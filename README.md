# Paragraph Spacer

Paste text where paragraphs run together and get a blank line between each one. Everything runs in the browser: your text is never uploaded anywhere.

Built with React 19, TypeScript, Vite and Tailwind CSS v4. It is installable as a PWA and works offline.

## Features

- **Two paragraph-detection modes**
  - **Every line**: each non-empty line becomes its own paragraph. Existing blank lines are collapsed, so already-spaced text is never spaced twice.
  - **Smart join**: for hard-wrapped text (emails, text copied from PDFs). Lines that stop mid-sentence are joined back together. A paragraph break is kept at a blank line, at a list item (`-`, `*`, `•`, `1.`, `2)`, `(a)`), and after a line that ends a sentence early.
- **Adjustable spacing**: 0 to 10 blank lines between paragraphs (0 gives a single line break).
- **Trim spaces around lines**, on by default.
- **Open or drop files**: `.txt`, `.md`, `.markdown`, `.text`, `.csv`, `.log`, up to 25 MB. Drop a file anywhere on the page.
- **Copy, download, reuse**: copy the result, download it as `spaced-text.txt`, or move the result back into the input to process it again.
- **Auto-copy**: optionally copy the result as soon as you paste or open a file.
- **Undo**: anything that replaces the whole input (Paste, Example, Clear, Move result to input, opening a file) can be undone, with up to 10 steps kept. Typing in the box uses the browser's normal undo.
- **Live counts**: words, characters and lines for the input, and words, characters and paragraphs for the result.
- **Large texts stay responsive**: inputs over 200,000 characters are processed in a Web Worker, with a progress bar while it runs.
- **Themes**: System, Light or Dark, with no flash of the wrong theme on load.
- **Remembers your settings** (mode, spacing, trim, auto-copy, theme) in `localStorage`.
- **Mobile friendly**: the result actions are pinned to the bottom of the screen on phones.

## Keyboard shortcuts

`Mod` is `Ctrl` on Windows and Linux, and `Cmd` on macOS.

| Shortcut          | Action                |
| ----------------- | --------------------- |
| `Mod` + `Enter`   | Copy result           |
| `Mod` + `Shift` + `Enter` | Download .txt |
| `Alt` + `M`       | Move result to input  |
| `Alt` + `U`       | Undo last replace     |
| `Alt` + `X`       | Clear                 |

## Getting started

You need Node.js 20 or newer.

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually http://localhost:5173).

### Scripts

| Script            | What it does                                        |
| ----------------- | --------------------------------------------------- |
| `npm run dev`     | Start the dev server with hot reload                |
| `npm run build`   | Type-check with `tsc --noEmit`, then build to `dist/` |
| `npm run preview` | Serve the production build locally                  |

## Building and deploying

```bash
npm run build
```

The output in `dist/` is a static site. Host it on any static host (GitHub Pages, Netlify, Cloudflare Pages, S3, and so on).

`vite.config.ts` sets `base: "./"`, so the build works from the domain root or from any subfolder without extra configuration.

### Offline support

The service worker (`public/sw.js`) is registered only in production builds served over `http(s)`. It precaches the app shell and caches the JS and CSS bundles on first load, using a stale-while-revalidate strategy. If you change the cached shell, bump the `CACHE` name in `public/sw.js` so old caches are cleared.

## Project structure

```
├── index.html                  # Entry page; applies the saved theme before first paint
├── public/                     # Icons, web manifest, service worker
├── src/
│   ├── main.tsx                # App entry and service worker registration
│   ├── App.tsx                 # The whole UI: settings, editor, actions, help
│   ├── index.css               # Tailwind import, dark-mode variant, toast styles
│   ├── components/
│   │   ├── GapField.tsx        # Blank-lines number input with reset button
│   │   ├── SelectField.tsx     # Labelled select (used for the theme)
│   │   ├── Switch.tsx          # Accessible toggle switch
│   │   ├── styles.ts           # Shared class strings (buttons, surface, textarea)
│   │   └── ui/                 # Small UI kit: tabs, select, dropdown, collapsible,
│   │                           #   file drop, toast, progress, kbd, slot
│   ├── hooks/
│   │   ├── useSpacer.ts        # Runs the spacing logic, off-thread for large inputs
│   │   ├── useTheme.ts         # Applies the theme class to <html>
│   │   └── ...                 # Positioning, outside-press, file-drop helpers
│   └── lib/
│       ├── spacing.ts          # Core logic: paragraph detection, spacing, stats
│       ├── spacing.worker.ts   # Web Worker wrapper around spacing.ts
│       ├── settings.ts         # Load and save settings with validation
│       ├── engines/keyboardEngine/  # Keyboard shortcut engine
│       └── tools/              # Small helpers (file reading, download, class names)
└── vite.config.ts              # Vite, React and Tailwind plugins; `@` alias for `/src`
```

## How the spacing works

The logic lives in `src/lib/spacing.ts` and has no dependency on React or the DOM.

```ts
import { spaceParagraphs, processText } from "@/lib/spacing";

spaceParagraphs("One.\nTwo.", { mode: "lines", gap: 1 });
// "One.\n\nTwo."

processText(text, { mode: "smart", gap: 2, trimLines: true });
// { output, input: { chars, words, lines }, result: { chars, words, lines } }
```

In Smart join mode the code estimates the text's wrap width as the 90th percentile of line lengths, so one stray long line doesn't skew it. A line continues into the next one unless:

- the next line starts a list item, or
- the line is clearly short (under half the wrap width), or
- the line ends a sentence and stops before the wrap width.

A hyphen that ends a line is removed when the lines are joined (`well-` + `known` becomes `well-known`).

## Browser support

Any current evergreen browser (Chrome, Edge, Firefox, Safari). Copy uses the async Clipboard API and falls back to a legacy method if it is refused. The Paste button needs clipboard read permission (a secure context: `https://` or `localhost`); if the browser blocks it, paste into the box with `Ctrl`/`Cmd` + `V` instead.

## Privacy

There is no backend, no analytics and no network request involving your text. The only thing stored is your settings, in your browser's `localStorage`.
