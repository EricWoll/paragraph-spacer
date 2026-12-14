"use client";

import { createContext, use } from "react";

import type { FileRejection } from "@/lib/tools/files.tools";

/** What `<FileDrop>` shares with everything inside it. It changes when the files, the rejections or the drag do. */
export interface FileDropContextValue {
    /** The files held now: accepted ones, in the order they came. */
    files: readonly File[];

    /** The files the last drop, pick or paste turned away, and why. Empty after one that turned none away, and after `clear()`. */
    rejections: readonly FileRejection[];

    /** Files are being dragged over the zone (over the page, with `page`). */
    isDragging: boolean;

    /**
     * ...and some of them probably won't be taken: there is no room for them, or their type isn't accepted. Only
     * what the browser tells during a drag is known: a file too big, or one with a wrong extension, is turned away
     * at the drop. Use it to style, never to stop anything.
     */
    isRejecting: boolean;

    disabled: boolean;

    /** Open the file picker, or with `directory`, the folder picker. It must come from a click or a key press, like any picker. */
    open: (options?: { directory?: boolean }) => void;

    /** Let go of a file. It goes through `onValueChange` like everything else. */
    remove: (file: File) => void;

    /** Let go of every file, and forget the rejections. */
    clear: () => void;

    /** Forget the rejections, once they have been shown. */
    clearRejections: () => void;
}

export const FileDropContext = createContext<FileDropContextValue | null>(null);

export function useFileDropContext(part: string): FileDropContextValue {
    const context = use(FileDropContext);
    if (!context) throw new Error(`<${part}> must be rendered inside <FileDrop>.`);
    return context;
}

export type UseFileDropResult = FileDropContextValue;

/**
 * For components inside a `<FileDrop>`: the files it holds, what it turned away, whether files are being dragged
 * over it, and the means to open the picker or let go of a file. Your own file list, error message or "browse"
 * button reads from here.
 *
 * @example
 * function FileList() {
 *     const { files, remove } = useFileDrop();
 *
 *     return (
 *         <ul>
 *             {files.map((file) => (
 *                 <li key={`${file.name}${file.lastModified}`}>
 *                     {file.name} <button onClick={() => remove(file)}>Remove</button>
 *                 </li>
 *             ))}
 *         </ul>
 *     );
 * }
 */
export function useFileDrop(): UseFileDropResult {
    return useFileDropContext("useFileDrop()");
}
