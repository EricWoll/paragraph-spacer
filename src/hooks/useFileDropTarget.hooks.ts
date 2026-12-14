// @docs-page
"use client";

import { useCallback, useEffect, useInsertionEffect, useRef, useState, type RefCallback } from "react";

import { isFileDrag, peekFileDrag, type FileDragInfo } from "@/lib/tools/files.tools";

export type { FileDragInfo } from "@/lib/tools/files.tools";

export interface UseFileDropTargetOptions {
    /**
     * Take files dropped anywhere on the page, not only on the element `ref` is on. It is what lets a
     * "drop to upload" cover the whole window, and it keeps a file dropped beside the target from making the
     * browser open it in place of your page. Nothing is attached to the element then.
     *
     * @default false
     */
    page?: boolean;

    /** Pay attention to drags (and pastes) at all. Turned off, the browser does what it always does. @default true */
    enabled?: boolean;

    /**
     * Files were dropped. Read them from `transfer` before your handler returns (or call `readTransfer`, which
     * does it for you): the browser empties it once the handler is done. A drop that something more specific
     * already took (it called `preventDefault()`) never gets here.
     */
    onDropFiles?: (transfer: DataTransfer, event: DragEvent) => void;

    /**
     * Files were pasted: a screenshot, or a file copied in a file manager. Passing it turns paste on. It
     * listens where the drop does (the element, or the page), and a paste of text into a field is left alone
     * even when the clipboard has a picture along with it.
     */
    onPasteFiles?: (transfer: DataTransfer, event: ClipboardEvent) => void;
}

export interface UseFileDropTargetResult {
    /** Put it on the element that takes drops. It does nothing with `page`. It can move to another element, or be merged with a ref of yours. */
    ref: RefCallback<HTMLElement>;

    /** Files are being dragged over the target (or, with `page`, over the page). */
    isOver: boolean;

    /** What the drag says about its files, while `isOver`: how many and of what type. `null` otherwise. */
    info: FileDragInfo | null;
}

/** A paste into a text field, which may bring a picture of the copied text along. */
function isTextPaste(data: DataTransfer, target: EventTarget | null): boolean {
    const types = Array.from(data.types);
    if (!types.includes("text/plain") && !types.includes("text/html")) return false;

    return target instanceof Element && target.closest("input,textarea,select,[contenteditable]:not([contenteditable='false'])") !== null;
}

/**
 * A place that files can be dropped on, with none of the usual traps.
 *
 * The state is right however the pointer travels over the children. A drag leaving a child fires `dragleave`
 * while the one entering its parent has already fired `dragenter`, which is why a counter, or `relatedTarget`,
 * flickers or sticks in one browser or another. This keeps the set of elements the drag is inside, drops the
 * ones that have left the page, and ends the drag when the set is empty, on a drop, or on a drop that
 * something swallowed.
 *
 * Only drags that carry files take part: text, links and the page's own elements are left to the browser, so
 * a field inside the target still takes a dropped word. Re-renders happen when files arrive and when they
 * leave, never while they move.
 *
 * `useFileDrop`, in `<FileDrop>`, is made of this plus rules for what to keep; use this when you want only the
 * target.
 *
 * @example
 * function Target() {
 *     const { ref, isOver } = useFileDropTarget({
 *         onDropFiles: async (transfer) => {
 *             const { files } = await readTransfer(transfer, { directories: true });
 *             upload(files);
 *         },
 *     });
 *
 *     return <div ref={ref} data-over={isOver || undefined}>Drop files here</div>;
 * }
 *
 * @example
 * // Anywhere on the page, with an overlay while files are over it.
 * const { isOver } = useFileDropTarget({ page: true, onDropFiles });
 * return isOver && <div className="fixed inset-0">Drop to upload</div>;
 */
export function useFileDropTarget(options: UseFileDropTargetOptions = {}): UseFileDropTargetResult {
    const { page = false, enabled = true } = options;
    const pastes = options.onPasteFiles !== undefined;

    // Always your latest callbacks, without making the listeners come off and go on every render.
    const latest = useRef(options);

    useInsertionEffect(() => {
        latest.current = options;
    });

    const [info, setInfo] = useState<FileDragInfo | null>(null);

    const attach = useCallback(
        (node: HTMLElement | Document) => {
            // Everything under the drag that it has entered and not yet left.
            const inside = new Set<EventTarget>();
            let active = false;

            const stop = () => {
                inside.clear();
                if (!active) return;

                active = false;
                document.removeEventListener("drop", stop, true);
                setInfo(null);
            };

            const start = (event: DragEvent) => {
                if (event.target) inside.add(event.target);
                if (active) return;

                active = true;
                setInfo(peekFileDrag(event.dataTransfer));

                // A drop that a child stops from reaching this node leaves nothing else to end the drag. This does.
                document.addEventListener("drop", stop, true);
            };

            const enter = (event: DragEvent) => {
                if (!isFileDrag(event.dataTransfer)) return;

                // Cancelling `dragenter` and `dragover` is how an element says that it takes drops.
                event.preventDefault();
                start(event);
            };

            const over = (event: DragEvent) => {
                if (!isFileDrag(event.dataTransfer)) return;

                event.preventDefault();
                event.dataTransfer!.dropEffect = "copy";

                // Under a drag that began before this was here: it never saw it come in.
                if (!active) start(event);
            };

            const leave = (event: DragEvent) => {
                if (!active) return;

                if (event.target) inside.delete(event.target);
                for (const target of inside) if (!node.contains(target as Node)) inside.delete(target);

                if (inside.size === 0) stop();
            };

            const drop = (event: DragEvent) => {
                const transfer = event.dataTransfer;
                const files = isFileDrag(transfer);

                // Something more specific has taken it, or it isn't ours: the drag is over either way.
                if (!files || event.defaultPrevented) return stop();

                event.preventDefault();
                stop();
                latest.current.onDropFiles?.(transfer!, event);
            };

            const paste = (event: ClipboardEvent) => {
                const data = event.clipboardData;
                if (!data || data.files.length === 0 || event.defaultPrevented || isTextPaste(data, event.target)) return;

                event.preventDefault();
                latest.current.onPasteFiles?.(data, event);
            };

            node.addEventListener("dragenter", enter as EventListener);
            node.addEventListener("dragover", over as EventListener);
            node.addEventListener("dragleave", leave as EventListener);
            node.addEventListener("drop", drop as EventListener);
            if (pastes) node.addEventListener("paste", paste as EventListener);

            return () => {
                node.removeEventListener("dragenter", enter as EventListener);
                node.removeEventListener("dragover", over as EventListener);
                node.removeEventListener("dragleave", leave as EventListener);
                node.removeEventListener("drop", drop as EventListener);
                node.removeEventListener("paste", paste as EventListener);
                stop();
            };
        },
        [pastes],
    );

    // The element goes in state, and the listeners follow it from an effect, rather than coming and going with the
    // ref callback itself: a ref that is a new function every render (yours, merged with this one) is detached and
    // attached again each time, and that must not end a drag that is under way.
    const [element, setElement] = useState<HTMLElement | null>(null);

    const ref = useCallback<RefCallback<HTMLElement>>(
        (node) => {
            if (!page) setElement(node);
        },
        [page],
    );

    useEffect(() => {
        if (!enabled) return;

        const target = page ? document : element;
        return target ? attach(target) : undefined;
    }, [attach, enabled, page, element]);

    return { ref, isOver: info !== null, info };
}

export default useFileDropTarget;
