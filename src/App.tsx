import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ChevronDown,
    ClipboardPaste,
    Copy,
    Download,
    FileUp,
    FileText,
    ArrowLeftFromLine,
    Trash2,
    Undo2,
    Wand2,
} from 'lucide-react';

import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible/collapsible.components';
import {
    FileDrop,
    formatFileSize,
    type FileDropEvent,
} from '@/components/ui/fileDrop/fileDrop.components';
import { Kbd } from '@/components/ui/kbd/kbd.components';
import { Progress } from '@/components/ui/progress/progress.components';
import {
    Tabs,
    TabsContent,
    TabsList,
    TabsTrigger,
} from '@/components/ui/tabs/tabs.components';
import { Toaster, toast } from '@/components/ui/toast/toast.components';
import { useKeyboard } from '@/lib/engines/keyboardEngine/reactKeyboardHook';

import { GapField } from '@/components/GapField';
import { SelectField, type Option } from '@/components/SelectField';
import { Switch } from '@/components/Switch';
import { btnGhost, btnPrimary, surface, textarea } from '@/components/styles';
import { useSpacer } from '@/hooks/useSpacer';
import { useTheme } from '@/hooks/useTheme';
import {
    copyText,
    downloadText,
    formatNumber,
    readClipboard,
} from '@/lib/browser';
import {
    loadSettings,
    saveSettings,
    type Settings,
    type Theme,
} from '@/lib/settings';
import { DEFAULT_GAP, type Mode, type SpacingOptions } from '@/lib/spacing';

/* -------------------------------------------------------------------------- */

const SAMPLES: Record<Mode, string> = {
    lines: 'This is a paragraph.\nAnd this is the next one.\nPaste your own text here and every line becomes its own spaced paragraph.',
    smart:
        'Hard-wrapped text, like an email or text copied out of a PDF, breaks lines in\n' +
        'the middle of sentences. Smart join stitches those lines back into one tidy\n' +
        'paragraph.\n' +
        'A new paragraph starts here, and it is joined the same way, however many\n' +
        'lines it was split over.\n' +
        '- List items stay on their own lines\n' +
        '- so they are not merged into the text above',
};

const THEME_OPTIONS: readonly Option<Theme>[] = [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
];

const MODE_HELP: Record<Mode, string> = {
    lines: 'Every line becomes its own paragraph. Best for text where each line is already a paragraph.',
    smart: 'Joins lines that are only wrapped and spaces the real paragraphs. Blank lines and list items always start a new paragraph.',
};

const ACCEPT =
    '.txt,.md,.markdown,.text,.csv,.log,text/plain,text/markdown,text/csv';
const MAX_FILE_BYTES = 25 * 1024 * 1024;
const NO_FILES: File[] = []; // the drop zone holds nothing: every arrival goes straight into the editor
const HISTORY_LIMIT = 10;
const HISTORY_MAX_CHARS = 20_000_000;

const REJECTION_TEXT: Record<string, string> = {
    type: 'Only text files can be opened (.txt, .md, .csv, .log).',
    'too-large': `That file is over ${formatFileSize(MAX_FILE_BYTES)}.`,
    'too-small': 'That file is empty.',
    directory: "Folders can't be opened. Choose a text file.",
};

const toastClassNames = {
    card: 'rounded-xl border border-slate-200 bg-white text-slate-900 shadow-lg dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100',
    content: 'flex items-center gap-3 p-3.5 pr-9',
    icon: 'flex size-5 shrink-0 items-center justify-center [&_svg]:size-[18px]',
    body: 'min-w-0 flex-1',
    title: 'text-sm font-medium',
    description: 'text-xs text-slate-500 dark:text-slate-400',
    actions: 'flex gap-2',
    action: 'cursor-pointer rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
    cancel: 'rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800',
    close: 'hover:cursor-pointer absolute top-1 right-1 grid size-6 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 [&_svg]:size-3.5',
    progress: 'h-0.5 bg-indigo-500',
};

/** Waits for a value to stop changing, so a screen reader isn't told about every keystroke. */
function useDebounced<T>(value: T, ms: number): T {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const timer = window.setTimeout(() => setDebounced(value), ms);
        return () => window.clearTimeout(timer);
    }, [value, ms]);
    return debounced;
}

function pluralize(n: number, one: string, many = `${one}s`) {
    return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

/* -------------------------------------------------------------------------- */

export default function App() {
    const [settings, setSettings] = useState<Settings>(loadSettings);
    const [input, setInput] = useState('');
    const [canUndo, setCanUndo] = useState(false);

    const theme = useTheme(settings.theme);
    useEffect(() => saveSettings(settings), [settings]);

    const update = useCallback(
        <K extends keyof Settings>(key: K, value: Settings[K]) => {
            setSettings((s) => ({ ...s, [key]: value }));
        },
        [],
    );

    const options = useMemo<SpacingOptions>(
        () => ({
            mode: settings.mode,
            gap: settings.gap,
            trimLines: settings.trimLines,
        }),
        [settings.mode, settings.gap, settings.trimLines],
    );
    const spacer = useSpacer(input, options);
    const { output, busy } = spacer;

    /* -- input history (undo for anything that replaces the whole text) ------ */
    const inputRef = useRef(input);
    const history = useRef<string[]>([]);
    const inputEl = useRef<HTMLTextAreaElement>(null);
    const autoCopyPending = useRef(false);
    const autoCopyTimer = useRef<number | undefined>(undefined);

    const armAutoCopy = useCallback(() => {
        autoCopyPending.current = true;
        window.clearTimeout(autoCopyTimer.current);
        autoCopyTimer.current = window.setTimeout(
            () => (autoCopyPending.current = false),
            8000,
        );
    }, []);

    const undo = useCallback(() => {
        const previous = history.current.pop();
        if (previous === undefined) return;
        inputRef.current = previous;
        setInput(previous);
        setCanUndo(history.current.length > 0);
        toast.info('Undone', { id: 'undo', duration: 2000 });
    }, []);

    const replaceInput = useCallback(
        (
            next: string,
            message: string,
            { autoCopy = false }: { autoCopy?: boolean } = {},
        ) => {
            const current = inputRef.current;
            if (next === current) return;

            if (current !== '') {
                history.current.push(current);
                let total = history.current.reduce(
                    (sum, h) => sum + h.length,
                    0,
                );
                while (
                    history.current.length > HISTORY_LIMIT ||
                    (total > HISTORY_MAX_CHARS && history.current.length > 1)
                ) {
                    total -= history.current.shift()!.length;
                }
            }
            inputRef.current = next;
            setInput(next);
            setCanUndo(history.current.length > 0);
            if (autoCopy && settings.autoCopy) armAutoCopy();

            toast.success(message, {
                id: 'replace',
                duration: 7000,
                action:
                    current === ''
                        ? undefined
                        : { label: 'Undo', onClick: undo },
            });
        },
        [armAutoCopy, settings.autoCopy, undo],
    );

    /* -- actions ------------------------------------------------------------- */
    const copyResult = useCallback(async () => {
        if (busy)
            return void toast.info('Still working on a large text…', {
                id: 'busy',
                duration: 2500,
            });
        if (!output)
            return void toast.info(
                'Nothing to copy yet. Add some text first.',
                { id: 'empty', duration: 3000 },
            );
        const ok = await copyText(output);
        if (ok)
            toast.success('Copied to clipboard', {
                id: 'copy',
                description: pluralize(spacer.result.lines, 'paragraph'),
                duration: 2500,
            });
        else
            toast.error("Couldn't copy", {
                id: 'copy',
                description: 'Select the result and copy it manually.',
            });
    }, [busy, output, spacer.result.lines]);

    const downloadResult = useCallback(() => {
        if (busy)
            return void toast.info('Still working on a large text…', {
                id: 'busy',
                duration: 2500,
            });
        if (!output)
            return void toast.info('Nothing to download yet.', {
                id: 'empty',
                duration: 3000,
            });
        downloadText('spaced-text.txt', output);
        toast.success('Downloaded spaced-text.txt', {
            id: 'download',
            duration: 2500,
        });
    }, [busy, output]);

    const moveToInput = useCallback(() => {
        if (busy || !output) return;
        replaceInput(output, 'Result moved to the input box');
    }, [busy, output, replaceInput]);

    const clearAll = useCallback(() => {
        if (inputRef.current === '') return;
        replaceInput('', 'Cleared');
        inputEl.current?.focus();
    }, [replaceInput]);

    const loadExample = useCallback(
        () => replaceInput(SAMPLES[settings.mode], 'Example loaded'),
        [replaceInput, settings.mode],
    );

    const pasteFromClipboard = useCallback(async () => {
        const text = await readClipboard();
        if (text === null) {
            inputEl.current?.focus();
            toast.info('Your browser blocked clipboard access', {
                id: 'clipboard',
                description:
                    'Click the box, then press Ctrl+V (or ⌘V) to paste.',
                duration: 7000,
            });
            return;
        }
        if (text === '')
            return void toast.info('The clipboard is empty', {
                id: 'clipboard',
                duration: 3000,
            });
        replaceInput(text, 'Pasted from clipboard', { autoCopy: true });
    }, [replaceInput]);

    const onFiles = useCallback(
        async ({ accepted, rejected }: FileDropEvent) => {
            if (rejected.length > 0) {
                const { file, reasons } = rejected[0];
                toast.error(`Couldn't open ${file.name}`, {
                    id: 'file-error',
                    description:
                        REJECTION_TEXT[reasons[0]] ??
                        "That file can't be used.",
                });
            }
            const file = accepted[0];
            if (!file) return;
            try {
                replaceInput(
                    await file.text(),
                    `Opened ${file.name} (${formatFileSize(file.size)})`,
                    { autoCopy: true },
                );
            } catch {
                toast.error(`Couldn't read ${file.name}`, { id: 'file-error' });
            }
        },
        [replaceInput],
    );

    /* -- automatic copy after a paste or file open ---------------------------- */
    useEffect(() => {
        if (!autoCopyPending.current || busy || output === '') return;
        autoCopyPending.current = false;
        void copyText(output).then((ok) => {
            if (ok)
                toast.success('Result copied automatically', {
                    id: 'copy',
                    description: pluralize(spacer.result.lines, 'paragraph'),
                    duration: 3000,
                });
            else
                toast.error("Couldn't copy automatically", {
                    id: 'copy',
                    description: 'Press Copy result instead.',
                });
        });
    }, [output, busy, spacer.result.lines]);

    useEffect(() => () => window.clearTimeout(autoCopyTimer.current), []);

    /* -- keyboard shortcuts ----------------------------------------------------- */
    useKeyboard(
        {
            'ctrl+enter': { handler: copyResult, title: 'Copy result' },
            'ctrl+shift+enter': {
                handler: downloadResult,
                title: 'Download .txt',
            },
            'alt+u': { handler: undo, title: 'Undo' },
            'alt+m': { handler: moveToInput, title: 'Move result to input' },
            'alt+x': { handler: clearAll, title: 'Clear' },
        },
        { allowInInputs: true },
    );

    /* -- screen reader summary, debounced -------------------------------------- */
    const summary = useDebounced(
        output
            ? `Result ready: ${pluralize(spacer.result.lines, 'paragraph')}, ${pluralize(spacer.result.words, 'word')}.`
            : '',
        700,
    );

    const empty = input === '';
    const hasOutput = output !== '' && !busy;

    return (
        <FileDrop
            page
            accept={ACCEPT}
            maxSize={MAX_FILE_BYTES}
            minSize={1}
            value={NO_FILES}
            onFiles={onFiles}
            className="min-h-dvh bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
        >
            <FileDrop.Indicator className="pointer-events-none fixed inset-0 z-30 grid place-items-center bg-indigo-600/15 p-6 backdrop-blur-sm">
                <div className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-indigo-500 bg-white px-8 py-6 text-lg font-medium text-indigo-700 shadow-xl dark:bg-slate-900 dark:text-indigo-300">
                    <FileUp className="size-6" aria-hidden="true" /> Drop a text
                    file to open it
                </div>
            </FileDrop.Indicator>
            <FileDrop.Indicator
                when="rejecting"
                className="pointer-events-none fixed inset-x-0 top-4 z-40 mx-auto w-fit rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white shadow-lg"
            >
                That doesn't look like a text file
            </FileDrop.Indicator>

            <div className="mx-auto max-w-6xl px-4 pt-8 pb-28 sm:px-6 sm:pt-10 md:pb-12">
                {/* header */}
                <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-semibold tracking-tight">
                            Paragraph Spacer
                        </h1>
                        <p className="mt-2 max-w-2xl text-slate-600 dark:text-slate-400">
                            Paste text where paragraphs run together and get a
                            blank line between each one. Runs entirely in your
                            browser; nothing is uploaded.
                        </p>
                    </div>
                    <SelectField
                        className="w-32"
                        label="Theme"
                        value={settings.theme}
                        options={THEME_OPTIONS}
                        onChange={(v) => update('theme', v)}
                    />
                </header>

                {/* settings */}
                <section
                    aria-label="Settings"
                    className={`${surface} mb-5 grid gap-5 p-4 sm:p-5 md:grid-cols-[1.4fr_1fr_1fr]`}
                >
                    <div>
                        <span className="mb-1.5 block text-xs font-medium tracking-wide text-slate-500 uppercase dark:text-slate-400">
                            Mode
                        </span>
                        <Tabs
                            value={settings.mode}
                            onValueChange={(v) => update('mode', v as Mode)}
                        >
                            <TabsList
                                aria-label="Paragraph detection mode"
                                className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
                            >
                                {(['lines', 'smart'] as const).map((mode) => (
                                    <TabsTrigger
                                        key={mode}
                                        value={mode}
                                        className="enabled:hover:cursor-pointer rounded-lg px-3.5 py-1.5 text-sm font-medium text-slate-600 transition focus-visible:outline-2 focus-visible:outline-indigo-500 data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-sm dark:text-slate-400 dark:data-[state=active]:bg-slate-950 dark:data-[state=active]:text-white"
                                    >
                                        {mode === 'lines'
                                            ? 'Every line'
                                            : 'Smart join'}
                                    </TabsTrigger>
                                ))}
                            </TabsList>
                            {/* Invisible copies of every help text share one grid
                                cell with the real one, so the cell is always as
                                tall as the longest text (at any width) and the
                                settings area keeps its height across modes. */}
                            <div className="mt-2.5 grid text-sm text-slate-600 dark:text-slate-400">
                                {(['lines', 'smart'] as const).map((mode) => (
                                    <p
                                        key={mode}
                                        aria-hidden="true"
                                        className="invisible col-start-1 row-start-1 select-none"
                                    >
                                        {MODE_HELP[mode]}
                                    </p>
                                ))}
                                {(['lines', 'smart'] as const).map((mode) => (
                                    <TabsContent
                                        key={mode}
                                        value={mode}
                                        className="col-start-1 row-start-1"
                                    >
                                        {MODE_HELP[mode]}
                                    </TabsContent>
                                ))}
                            </div>
                        </Tabs>
                    </div>

                    <GapField
                        value={settings.gap}
                        defaultValue={DEFAULT_GAP}
                        onChange={(v) => update('gap', v)}
                    />

                    <div className="flex flex-col justify-center gap-3.5">
                        <Switch
                            checked={settings.trimLines}
                            onChange={(v) => update('trimLines', v)}
                            label="Trim spaces around lines"
                        />
                        <Switch
                            checked={settings.autoCopy}
                            onChange={(v) => update('autoCopy', v)}
                            label="Copy result after paste"
                            hint="Copies automatically when you paste or open a file."
                        />
                    </div>
                </section>

                {/* quick actions */}
                <div className="mb-3 flex flex-wrap items-center gap-2">
                    <FileDrop.Trigger className={btnGhost}>
                        <FileUp className="size-4" aria-hidden="true" /> Open
                        file
                    </FileDrop.Trigger>
                    <button
                        type="button"
                        className={btnGhost}
                        onClick={pasteFromClipboard}
                    >
                        <ClipboardPaste className="size-4" aria-hidden="true" />{' '}
                        Paste
                    </button>
                    <button
                        type="button"
                        className={btnGhost}
                        onClick={loadExample}
                    >
                        <Wand2 className="size-4" aria-hidden="true" /> Example
                    </button>
                    <button
                        type="button"
                        className={btnGhost}
                        onClick={clearAll}
                        disabled={empty}
                    >
                        <Trash2 className="size-4" aria-hidden="true" /> Clear
                    </button>
                    <button
                        type="button"
                        className={btnGhost}
                        onClick={undo}
                        disabled={!canUndo}
                        title="Undo the last replace (Alt+U)"
                    >
                        <Undo2 className="size-4" aria-hidden="true" /> Undo
                    </button>
                </div>

                {/* editor */}
                <div className="grid gap-4 md:grid-cols-2">
                    <section>
                        <label
                            htmlFor="input"
                            className="mb-1.5 block text-sm font-medium"
                        >
                            Your text
                        </label>
                        <textarea
                            id="input"
                            ref={inputEl}
                            value={input}
                            onChange={(event) => {
                                inputRef.current = event.target.value;
                                setInput(event.target.value);
                            }}
                            onPaste={() => settings.autoCopy && armAutoCopy()}
                            placeholder="Paste or type text here, or drop a .txt file anywhere on the page…"
                            spellCheck={false}
                            autoCapitalize="off"
                            autoCorrect="off"
                            autoFocus
                            className={textarea}
                        />
                        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                            {pluralize(spacer.input.words, 'word')} ·{' '}
                            {pluralize(spacer.input.chars, 'character')} ·{' '}
                            {pluralize(spacer.input.lines, 'line')}
                        </p>
                    </section>

                    <section>
                        <label
                            htmlFor="output"
                            className="mb-1.5 block text-sm font-medium"
                        >
                            Spaced result
                        </label>
                        <div className="relative">
                            <textarea
                                id="output"
                                value={output}
                                readOnly
                                aria-busy={busy}
                                placeholder=""
                                className={`${textarea} bg-slate-100 dark:bg-slate-900/60 ${busy ? 'opacity-60' : ''}`}
                            />
                            {empty && (
                                <div className="pointer-events-none absolute inset-0 grid place-items-center p-6 text-center">
                                    <div className="max-w-xs text-slate-500 dark:text-slate-400">
                                        <FileText
                                            className="mx-auto mb-3 size-8 opacity-60"
                                            aria-hidden="true"
                                        />
                                        <p className="font-medium">
                                            Your spaced text appears here
                                        </p>
                                        <p className="mt-1 text-sm">
                                            Paste something on the left, or
                                            press Example to see how it works.
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>
                        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                            {pluralize(spacer.result.words, 'word')} ·{' '}
                            {pluralize(spacer.result.chars, 'character')} ·{' '}
                            {pluralize(spacer.result.lines, 'paragraph')}
                        </p>
                    </section>
                </div>

                {busy && (
                    <Progress
                        value={null}
                        aria-label="Processing a large text"
                        className="mt-4 h-1 rounded-full bg-slate-200 dark:bg-slate-800"
                        indicatorClassName="rounded-full bg-indigo-500"
                    />
                )}

                {/* result actions: pinned to the bottom of the screen on phones */}
                <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/90 px-4 py-3 backdrop-blur md:static md:mt-4 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none dark:border-slate-800 dark:bg-slate-950/90 dark:md:bg-transparent">
                    <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2">
                        <button
                            type="button"
                            className={`${btnPrimary} flex-1 md:flex-none`}
                            onClick={copyResult}
                            disabled={!hasOutput}
                        >
                            <Copy className="size-4" aria-hidden="true" /> Copy
                            result
                            <Kbd
                                binding="mod+enter"
                                className="hidden font-sans text-[11px] font-normal opacity-75 lg:inline"
                            />
                        </button>
                        <button
                            type="button"
                            className={btnGhost}
                            onClick={downloadResult}
                            disabled={!hasOutput}
                        >
                            <Download className="size-4" aria-hidden="true" />
                            <span className="hidden sm:inline">
                                Download .txt
                            </span>
                            <span className="sm:hidden">Save</span>
                        </button>
                        <button
                            type="button"
                            className={btnGhost}
                            onClick={moveToInput}
                            disabled={!hasOutput}
                        >
                            <ArrowLeftFromLine
                                className="size-4"
                                aria-hidden="true"
                            />
                            <span className="hidden sm:inline">
                                Move result to input
                            </span>
                            <span className="sm:hidden">Reuse</span>
                        </button>
                    </div>
                </div>

                <p role="status" className="sr-only">
                    {summary}
                </p>

                {/* help */}
                <Collapsible className={`${surface} mt-8`}>
                    <CollapsibleTrigger className="group flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-indigo-500">
                        How it works &amp; keyboard shortcuts
                        <ChevronDown
                            className="size-4 transition-transform group-data-[state=open]:rotate-180"
                            aria-hidden="true"
                        />
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                        <div className="grid gap-6 px-4 pt-1 pb-5 text-sm text-slate-600 md:grid-cols-2 dark:text-slate-400">
                            <div className="space-y-2">
                                <p>
                                    <strong className="text-slate-900 dark:text-slate-100">
                                        Every line
                                    </strong>{' '}
                                    treats each non-empty line as a paragraph.
                                    Existing blank lines are collapsed, so
                                    already-spaced text is never spaced twice.
                                </p>
                                <p>
                                    <strong className="text-slate-900 dark:text-slate-100">
                                        Smart join
                                    </strong>{' '}
                                    is for text that was hard-wrapped. It joins
                                    lines that stop mid-sentence and keeps a
                                    paragraph break where a line ends a sentence
                                    early, where there is a blank line, or where
                                    a list item starts.
                                </p>
                                <p>
                                    Open a file with the button or drop a{' '}
                                    <code>.txt</code>, <code>.md</code>,{' '}
                                    <code>.csv</code> or <code>.log</code> file
                                    anywhere on the page. Your settings are
                                    remembered; your text never leaves this
                                    page.
                                </p>
                            </div>
                            <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5">
                                {[
                                    ['mod+enter', 'Copy result'],
                                    ['mod+shift+enter', 'Download .txt'],
                                    ['alt+m', 'Move result to input'],
                                    ['alt+u', 'Undo last replace'],
                                    ['alt+x', 'Clear'],
                                ].map(([binding, label]) => (
                                    <div key={binding} className="contents">
                                        <dt>
                                            <Kbd
                                                binding={binding}
                                                className="inline-block rounded-md border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                            />
                                        </dt>
                                        <dd>{label}</dd>
                                    </div>
                                ))}
                            </dl>
                        </div>
                    </CollapsibleContent>
                </Collapsible>
            </div>

            <Toaster
                position="bottom-right"
                classNames={toastClassNames}
                data-theme={theme}
            />
        </FileDrop>
    );
}
