// @docs-page
import { reportError } from "@/lib/tools/reportError.tools";

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

/** Where a batch of files came from. */
export type FileSource = "drop" | "pick" | "paste";

/**
 * Why a file was turned away. The first six are the library's own. A `validate` function can return any other
 * string, and it is passed on as it is.
 */
export type FileRejectReason = "type" | "too-large" | "too-small" | "too-many" | "duplicate" | "directory" | (string & {});

/** A file that was turned away, and why. A file can have several reasons. */
export interface FileRejection {
    file: File;
    reasons: FileRejectReason[];
}

/** What can be accepted: a comma separated string like an `<input accept>`, or a list of the same. */
export type FileAccept = string | readonly string[];

/** What a custom `validate` function may return: a reason, several, or nothing for "fine". */
export type FileValidation = string | readonly string[] | null | undefined | void;

export interface FileRules {
    /**
     * What types are accepted, as in `<input accept>`: `".pdf"` (an extension), `"image/png"` (a type) and
     * `"image/*"` (any type of a kind), separated by commas. Case does not matter. Leave it out for anything.
     */
    accept?: FileAccept;

    /** Several files can be held at once. Without it a new file replaces the old one. @default false */
    multiple?: boolean;

    /** How many files can be held at once, counting the ones already held. Only with `multiple`. @default Infinity */
    maxFiles?: number;

    /** The largest a file can be, in bytes. @default Infinity */
    maxSize?: number;

    /** The smallest a file can be, in bytes. Set it to `1` to turn away empty files. @default 0 */
    minSize?: number;

    /** The same file can be held twice. Files are the same if name (or folder path), size and date match. @default false */
    allowDuplicates?: boolean;

    /** Your own rule. Return a reason to turn the file away, or nothing to take it. It runs once per file. */
    validate?: (file: File) => FileValidation;
}

export interface FileFilterResult {
    accepted: File[];
    rejected: FileRejection[];
}

/** What a drag says about the files in it, before they are dropped. The browser doesn't say more than this. */
export interface FileDragInfo {
    /** How many files are being dragged. `0` when the browser doesn't say. */
    count: number;

    /** Their types, in the same order. An empty string is a type the browser doesn't know. */
    types: readonly string[];
}

/* -------------------------------------------------------------------------- */
/*  Accept                                                                    */
/* -------------------------------------------------------------------------- */

/** An `accept` as a list of lowercase tokens: `".PDF, image/*"` becomes `[".pdf", "image/*"]`. */
export function parseAccept(accept: FileAccept | undefined): string[] {
    if (!accept) return [];

    const parts = typeof accept === "string" ? accept.split(",") : accept.flatMap((part) => part.split(","));

    return parts.map((part) => part.trim().toLowerCase()).filter(Boolean);
}

/** The value for an `<input accept>`: the tokens joined, or `undefined` for "anything". */
export function acceptAttribute(accept: FileAccept | undefined): string | undefined {
    const tokens = parseAccept(accept);
    return tokens.length ? tokens.join(",") : undefined;
}

function matchesTokens(file: Pick<File, "name" | "type">, tokens: readonly string[]): boolean {
    const name = file.name.toLowerCase();
    // `text/plain;charset=utf-8` is `text/plain`.
    const type = file.type.split(";")[0].trim().toLowerCase();

    return tokens.some((token) => {
        if (token === "*" || token === "*/*") return true;
        if (token.startsWith(".")) return name.endsWith(token);
        if (token.endsWith("/*")) return type.startsWith(token.slice(0, -1));
        return type === token;
    });
}

/**
 * Whether a file is of an accepted type, by the same rules as `<input accept>`: an extension (`.pdf`) matches the
 * end of the name, a kind (`image/*`) the start of the type, and a type (`image/png`) the whole of it. A file
 * whose type the system doesn't know has an empty type, so only an extension can accept it.
 *
 * @example
 * matchesAccept(file, "image/*,.heic"); // a photo, or a HEIC the system calls nothing in particular
 */
export function matchesAccept(file: Pick<File, "name" | "type">, accept: FileAccept | undefined): boolean {
    const tokens = parseAccept(accept);
    return tokens.length === 0 || matchesTokens(file, tokens);
}

/* -------------------------------------------------------------------------- */
/*  Rules                                                                     */
/* -------------------------------------------------------------------------- */

/** Two files with the same key are taken to be the same file. A file from a folder counts its path. */
export function fileKey(file: File): string {
    return `${file.webkitRelativePath || file.name}\u0000${file.size}\u0000${file.lastModified}`;
}

function runValidate(validate: FileRules["validate"], file: File): string[] {
    if (!validate) return [];

    try {
        const result = validate(file);
        if (result == null) return [];
        return typeof result === "string" ? (result ? [result] : []) : result.filter(Boolean);
    } catch (error) {
        // A rule that throws is a bug in the rule. The file is not taken on its say-so, and the bug is seen.
        reportError(error);
        return ["error"];
    }
}

/**
 * Sorts new files into the ones that can be taken and the ones that can't, with the reasons. Files are looked at
 * in order, so when there is room for fewer than are offered, the first ones are taken and the rest are
 * `"too-many"`. A file that is turned away for any other reason doesn't use up room.
 *
 * Without `multiple` only one file is held and a new one replaces it, so what is held is neither a duplicate
 * nor in the way: the first acceptable new file is taken and any others are `"too-many"`.
 *
 * @example
 * const { accepted, rejected } = filterFiles(dropped, held, { accept: "image/*", multiple: true, maxFiles: 5, maxSize: 5 * 1024 * 1024 });
 */
export function filterFiles(incoming: Iterable<File>, current: readonly File[], rules: FileRules = {}): FileFilterResult {
    const { accept, multiple = false, maxFiles = Infinity, maxSize = Infinity, minSize = 0, allowDuplicates = false, validate } = rules;

    const tokens = parseAccept(accept);
    const seen = new Set<string>(allowDuplicates || !multiple ? [] : current.map(fileKey));
    let room = multiple ? Math.max(0, maxFiles - current.length) : 1;

    const accepted: File[] = [];
    const rejected: FileRejection[] = [];

    for (const file of incoming) {
        const reasons: FileRejectReason[] = [];

        if (tokens.length > 0 && !matchesTokens(file, tokens)) reasons.push("type");
        if (file.size > maxSize) reasons.push("too-large");
        if (file.size < minSize) reasons.push("too-small");
        reasons.push(...runValidate(validate, file));

        const key = fileKey(file);
        if (!allowDuplicates && seen.has(key)) reasons.push("duplicate");

        // Only a file that would be taken uses up, or is turned away for lack of, room.
        if (reasons.length === 0 && room <= 0) reasons.push("too-many");

        if (reasons.length > 0) {
            rejected.push({ file, reasons });
            continue;
        }

        accepted.push(file);
        seen.add(key);
        room--;
    }

    return { accepted, rejected };
}

/* -------------------------------------------------------------------------- */
/*  Drags                                                                     */
/* -------------------------------------------------------------------------- */

/** Whether a drag is carrying files, as opposed to text, a link or an element of the page. Safe during a drag. */
export function isFileDrag(transfer: DataTransfer | null | undefined): boolean {
    return !!transfer?.types && Array.from(transfer.types).includes("Files");
}

/** What the browser tells during a drag about its files: how many and of what types, not names or sizes. */
export function peekFileDrag(transfer: DataTransfer | null | undefined): FileDragInfo {
    const items = transfer?.items ? Array.from(transfer.items).filter((item) => item.kind === "file") : [];
    return { count: items.length, types: items.map((item) => item.type) };
}

/**
 * A guess, from what a drag tells, at whether any of its files will be turned away: more than there is room for,
 * or a type that isn't accepted. It only says yes when it is sure. Sizes, names and extensions aren't known
 * until the drop, so a drag that could still fail on those isn't called a reject. Use it to style, not to refuse.
 */
export function wouldReject(info: FileDragInfo, rules: Pick<FileRules, "accept" | "multiple" | "maxFiles">, held = 0): boolean {
    if (info.count === 0) return false;

    const { accept, multiple = false, maxFiles = Infinity } = rules;
    const room = multiple ? Math.max(0, maxFiles - held) : 1;
    if (info.count > room) return true;

    // An extension can't be checked against a type, so one anywhere in the list means the types can't be judged.
    const tokens = parseAccept(accept);
    if (tokens.length === 0 || tokens.some((token) => token.startsWith("."))) return false;

    return info.types.some((type) => type !== "" && !matchesTokens({ name: "", type }, tokens));
}

/* -------------------------------------------------------------------------- */
/*  Reading a drop                                                            */
/* -------------------------------------------------------------------------- */

export interface ReadTransferOptions {
    /** Open dropped folders and take the files in them. Without it a folder is a rejection. @default false */
    directories?: boolean;
}

export interface ReadTransferResult {
    /**
     * The files, in the order they were dropped. Those from a folder come in name order, folder by folder (the
     * file system's own order means nothing), and have `webkitRelativePath` set, as a folder picker does.
     */
    files: File[];

    /** Dropped folders, when `directories` is off. */
    rejected: FileRejection[];
}

/** Clutter that a file manager puts in folders. It is not what anyone meant to drop. */
const JUNK = new Set([".ds_store", "thumbs.db", "desktop.ini"]);

/** Names the way a file manager sorts them: "file2" before "file10", "a" with "A". */
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** A folder inside a folder, as far as it is followed. A real one is never this deep. A link that loops is. */
const MAX_DEPTH = 64;

interface Slot {
    entry: FileSystemEntry | null;
    file: File | null;
}

const readEntries = (reader: FileSystemDirectoryReader) =>
    new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));

const entryFile = (entry: FileSystemFileEntry) => new Promise<File>((resolve, reject) => entry.file(resolve, reject));

function withPath(file: File, path: string): File {
    Object.defineProperty(file, "webkitRelativePath", { value: path, configurable: true });
    return file;
}

const isJunk = (name: string) => JUNK.has(name.toLowerCase());

/** Compares two folder paths one name at a time, so that "a/2" comes before "a/10" and a folder sorts among the files beside it. */
function comparePaths(a: string, b: string): number {
    const left = a.split("/");
    const right = b.split("/");

    for (let index = 0; index < Math.min(left.length, right.length); index++) {
        const order = byName.compare(left[index], right[index]);
        if (order !== 0) return order;
    }

    return left.length - right.length;
}

/**
 * The files that a folder picker (`<input type="file" webkitdirectory>`) gave, treated as `readTransfer` treats a
 * dropped folder: the clutter a file manager leaves in folders (`.DS_Store`, `Thumbs.db`, `desktop.ini`) is left
 * out, and the rest is in name order, folder by folder. The browser hands a picked folder over in whatever order
 * the file system listed it, with the clutter in it.
 *
 * Use it on the files of your own folder input, so that picking a folder and dropping one end up the same.
 *
 * @example
 * const files = tidyFolderFiles(Array.from(input.files ?? []));
 */
export function tidyFolderFiles(files: Iterable<File>): File[] {
    const path = (file: File) => file.webkitRelativePath || file.name;

    return Array.from(files)
        .filter((file) => !isJunk(file.name))
        .sort((a, b) => comparePaths(path(a), path(b)));
}

async function walk(directory: FileSystemDirectoryEntry, parent: string, depth: number): Promise<File[]> {
    if (depth > MAX_DEPTH) return [];

    const reader = directory.createReader();
    const entries: FileSystemEntry[] = [];

    // A reader gives its entries a batch at a time (Chrome: a hundred), and an empty batch is the end.
    for (let batch = await readEntries(reader); batch.length > 0; batch = await readEntries(reader)) entries.push(...batch);

    // The order a file system lists a folder in means nothing, and differs between machines.
    entries.sort((a, b) => byName.compare(a.name, b.name));

    const path = `${parent}${directory.name}/`;

    const found = await Promise.all(
        entries.map(async (entry): Promise<File[]> => {
            try {
                if (entry.isDirectory) return await walk(entry as FileSystemDirectoryEntry, path, depth + 1);
                if (isJunk(entry.name)) return [];

                const file = await entryFile(entry as FileSystemFileEntry);
                return [withPath(file, `${path}${file.name}`)];
            } catch (error) {
                // A file that went away, or can't be read. It is not worth losing the rest of the folder for.
                reportError(error);
                return [];
            }
        }),
    );

    return found.flat();
}

/**
 * The files in a drop, folders included when asked. Call it from the `drop` event handler itself: it reads the
 * transfer before it waits for anything, because the browser empties a transfer as soon as the handler returns.
 *
 * A folder dropped on a page looks like a file (`dataTransfer.files` has an entry for it) that can't be read, so
 * without `directories` it is reported as a rejection (`"directory"`) rather than handed on.
 *
 * @example
 * element.addEventListener("drop", async (event) => {
 *     event.preventDefault();
 *     const { files } = await readTransfer(event.dataTransfer!, { directories: true });
 * });
 */
export function readTransfer(transfer: DataTransfer, { directories = false }: ReadTransferOptions = {}): Promise<ReadTransferResult> {
    const slots: Slot[] = [];
    const items = transfer.items;

    if (items && items.length > 0) {
        for (let index = 0; index < items.length; index++) {
            const item = items[index];
            if (item.kind !== "file") continue;

            slots.push({ entry: item.webkitGetAsEntry?.() ?? null, file: item.getAsFile() });
        }
    } else {
        for (const file of Array.from(transfer.files ?? [])) slots.push({ entry: null, file });
    }

    return collect(slots, directories);
}

async function collect(slots: Slot[], directories: boolean): Promise<ReadTransferResult> {
    const rejected: FileRejection[] = [];

    const groups = await Promise.all(
        slots.map(async ({ entry, file }): Promise<File[]> => {
            try {
                if (entry?.isDirectory) {
                    if (directories) return await walk(entry as FileSystemDirectoryEntry, "", 0);

                    rejected.push({ file: file ?? new File([], entry.name), reasons: ["directory"] });
                    return [];
                }

                if (file) return [file];
                return entry?.isFile ? [await entryFile(entry as FileSystemFileEntry)] : [];
            } catch (error) {
                reportError(error);
                return [];
            }
        }),
    );

    return { files: groups.flat(), rejected };
}

/* -------------------------------------------------------------------------- */
/*  Sizes                                                                     */
/* -------------------------------------------------------------------------- */

export interface FormatFileSizeOptions {
    /** The language for the digits. @default the user's language */
    locale?: string | readonly string[];

    /**
     * What a kilobyte is. `1024` is what file managers on Windows and most upload limits mean by "KB"; `1000` is
     * the SI kilobyte (kB) of macOS and drive makers.
     *
     * @default 1024
     */
    base?: 1000 | 1024;

    /** The most decimals shown above a byte. @default 1 */
    digits?: number;
}

const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/**
 * A size in bytes as people read it: `1536` is "1.5 KB". Digits follow the language, a number that rounds up to
 * the next unit moves to it ("1,023.99 KB" is "1 MB"), and what isn't a size (negative, `NaN`) is "0 B".
 *
 * @example
 * formatFileSize(5 * 1024 * 1024);                 // "5 MB"
 * formatFileSize(1500, { base: 1000, digits: 2 }); // "1.5 KB"
 * formatFileSize(1234567, { locale: "de" });       // "1,2 MB"
 */
export function formatFileSize(bytes: number, { locale, base = 1024, digits = 1 }: FormatFileSizeOptions = {}): string {
    const format = (value: number, unit: number) =>
        `${new Intl.NumberFormat(locale as string | string[] | undefined, { maximumFractionDigits: unit === 0 ? 0 : digits }).format(value)} ${UNITS[unit]}`;

    if (!Number.isFinite(bytes) || bytes <= 0) return format(0, 0);

    let unit = 0;
    let value = bytes;
    while (value >= base && unit < UNITS.length - 1) {
        value /= base;
        unit++;
    }

    // 1023.97 KB shows as "1024 KB" at one digit: say "1 MB" instead.
    const factor = 10 ** (unit === 0 ? 0 : digits);
    if (Math.round(value * factor) / factor >= base && unit < UNITS.length - 1) {
        value /= base;
        unit++;
    }

    return format(value, unit);
}
