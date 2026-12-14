// @docs-page
"use client";

import {
    useCallback,
    useEffect,
    useInsertionEffect,
    useMemo,
    useRef,
    useState,
    type ChangeEvent,
    type ComponentProps,
    type ElementType,
    type Ref,
} from "react";

import { Slot } from "@/components/ui/slot/slot.components";
import {
    FileDropContext,
    useFileDrop,
    useFileDropContext,
    type FileDropContextValue,
    type UseFileDropResult,
} from "@/components/ui/fileDrop/fileDrop.contexts";
import { useControllableState } from "@/hooks/useControllableState.hooks";
import { useFileDropTarget } from "@/hooks/useFileDropTarget.hooks";
import {
    acceptAttribute,
    filterFiles,
    readTransfer,
    tidyFolderFiles,
    wouldReject,
    type FileAccept,
    type FileRejection,
    type FileRules,
    type FileSource,
    type FileValidation,
} from "@/lib/tools/files.tools";
import { mergeRefs } from "@/lib/tools/react/mergeRefs.tools.react";
import { callSafely, reportError } from "@/lib/tools/reportError.tools";

const NO_FILES: readonly File[] = [];
const NO_REJECTIONS: readonly FileRejection[] = [];

/** Taken out of sight, but not out of the page: a form that can't be sent for want of a file has to be able to point at it. */
const INPUT_CLASSES = "sr-only";

function chain<E extends { defaultPrevented: boolean }>(theirs: ((event: E) => void) | undefined, ours: (event: E) => void) {
    return (event: E) => {
        theirs?.(event);
        if (!event.defaultPrevented) ours(event);
    };
}

/**
 * Makes an `<input type="file">` hold exactly these files, so a form that contains it sends them (and `required`
 * knows whether there are any). It is what lets files that were dropped, or pasted, be part of an ordinary form.
 */
function syncInput(input: HTMLInputElement | null, files: readonly File[]) {
    if (!input || typeof DataTransfer === "undefined") return;

    const held = input.files;
    if (held && held.length === files.length && files.every((file, index) => held[index] === file)) return;

    try {
        const transfer = new DataTransfer();
        for (const file of files) transfer.items.add(file);
        input.files = transfer.files;
    } catch {
        // A browser that can't build a file list: the component still holds the right files, a form just won't see them.
    }
}

/* -------------------------------------------------------------------------- */
/*  FileDrop                                                                  */
/* -------------------------------------------------------------------------- */

/** What one drop, pick or paste came to. */
export interface FileDropEvent {
    /** The files that were taken, in order. They have been added to what is held. */
    accepted: File[];

    /** The files that were turned away, with the reasons. */
    rejected: FileRejection[];

    source: FileSource;
}

export interface FileDropProps extends Omit<ComponentProps<"div">, "defaultValue"> {
    /** The files held, controlled. Pair it with `onValueChange`. */
    value?: readonly File[];

    /** The files to start with, when uncontrolled. @default [] */
    defaultValue?: readonly File[];

    /**
     * The files held changed: some were added, or let go of with `remove()` or `clear()`. It carries the whole
     * list. A controlled list that doesn't update `value` stays as it was.
     */
    onValueChange?: (files: File[]) => void;

    /**
     * Files arrived, by drop, picker or paste, and were sorted. It runs once per arrival, even if every file was
     * turned away, so it is the place to upload, or to show why. Wait for it, not for `onValueChange`, to react to
     * only what is new.
     */
    onFiles?: (event: FileDropEvent) => void;

    /**
     * What types are accepted, as in `<input accept>`: `".pdf"`, `"image/png"`, `"image/*"`, separated by commas
     * (or a list of them). It is also given to the picker, so the picker starts out showing only those.
     *
     * @default "any file"
     */
    accept?: FileAccept;

    /** Several files can be held, and new ones are added. Without it a new file replaces the old one. @default false */
    multiple?: boolean;

    /** The most files held at once, counting those already held. Only with `multiple`. @default Infinity */
    maxFiles?: number;

    /** The largest a file can be, in bytes. @default Infinity */
    maxSize?: number;

    /** The smallest a file can be, in bytes. Use `1` to turn away empty files. @default 0 */
    minSize?: number;

    /** The same file can be held twice. By default it is turned away as a `"duplicate"`. @default false */
    allowDuplicates?: boolean;

    /** Your own rule. Return a reason to turn the file away (it arrives in `rejections`), or nothing to take it. */
    validate?: (file: File) => FileValidation;

    /**
     * A dropped folder is opened and the files in it are taken, each with its path in `webkitRelativePath`.
     * Without it a dropped folder is turned away (`"directory"`): it can't be read as a file. It also gives
     * `<FileDrop.Trigger directory>` a folder picker to open.
     *
     * @default false
     */
    directories?: boolean;

    /**
     * Files pasted (a screenshot, a file copied in a file manager) are taken as if dropped, when focus is in the
     * zone, or anywhere with `page`. A paste of text into a field is left to the field.
     *
     * @default false
     */
    paste?: boolean;

    /**
     * Take drops anywhere on the page, not only on the zone, and show the drag everywhere: the zone is then the
     * place to put an overlay (`<FileDrop.Indicator>`). It also stops a file dropped beside the zone from making
     * the browser leave the page to open it.
     *
     * @default false
     */
    page?: boolean;

    /** Nothing can be dropped, picked or pasted, and the browser does what it does without us. @default false */
    disabled?: boolean;

    /** The name the files go under when a form is sent. Without one they aren't part of it. */
    name?: string;

    /** The `id` of a form that isn't an ancestor, as on any input. */
    form?: string;

    /** The form can't be sent without a file. It is the file input that says so. @default false */
    required?: boolean;

    /** On a phone, take the picture with the camera: `"user"` is the front one, `"environment"` the back. */
    capture?: boolean | "user" | "environment";

    /** Render as the one child element, for a zone of your own markup. @default false */
    asChild?: boolean;
}

/**
 * A place that takes files, dropped on it, picked with a button or pasted, with no styling of its own. It does
 * the parts that are hard to get right and leaves what it looks like to you: the drag state that doesn't
 * flicker over children, the rules (types, sizes, how many, duplicates), folders, and a real file input that
 * stays in step so it works inside a plain `<form>`.
 *
 * It holds the files, so a list of them is yours to draw (`useFileDrop()`), and it tells you what it did:
 * `onFiles` for each arrival, `onValueChange` for the list. Its parts are `FileDrop.Trigger`, a button that
 * opens the picker, and `FileDrop.Indicator`, which is there only while files are over the zone.
 *
 * The state is on the element for styling: `data-dragging`, `data-rejecting`, `data-disabled`, `data-filled`. Style
 * hooks: `data-slot="file-drop"` on the zone, `file-drop-trigger` and `file-drop-indicator` on its parts (the hidden
 * file inputs beside it are `file-drop-input`).
 *
 * The zone itself isn't a control: a keyboard or screen reader user gets in through the trigger, which is a
 * button. Say what is accepted in text near it, and put the result (the list, the errors) in an element with
 * `role="status"`, so that it is announced.
 *
 * @example
 * <FileDrop accept="image/*" multiple maxFiles={4} maxSize={5 * 1024 * 1024} onFiles={({ accepted }) => upload(accepted)}>
 *     <p>Drop pictures here, or</p>
 *     <FileDrop.Trigger>choose them</FileDrop.Trigger>
 * </FileDrop>
 *
 * @example
 * // Style the states with the data attributes (Tailwind: `data-dragging:` and `data-rejecting:`).
 * <FileDrop className="rounded-lg border-2 border-dashed p-8 data-dragging:border-blue-500 data-rejecting:border-red-500" />
 *
 * @example
 * // Part of a form: the files are sent under `name`, and `required` stops the submit without one.
 * <form action={save}>
 *     <FileDrop name="avatar" accept="image/*" required>
 *         <FileDrop.Trigger>Choose a picture</FileDrop.Trigger>
 *     </FileDrop>
 * </form>
 */
function FileDrop({
    value,
    defaultValue,
    onValueChange,
    onFiles,
    accept,
    multiple = false,
    maxFiles,
    maxSize,
    minSize,
    allowDuplicates,
    validate,
    directories = false,
    paste = false,
    page = false,
    disabled = false,
    name,
    form,
    required,
    capture,
    asChild = false,
    children,
    ref,
    ...rest
}: FileDropProps) {
    const [files, setFiles] = useControllableState<readonly File[]>({
        value,
        defaultValue: defaultValue ?? NO_FILES,
        onChange: (next) => callSafely(onValueChange, [...next]),
    });
    const [rejections, setRejections] = useState<readonly FileRejection[]>(NO_REJECTIONS);

    const rules: FileRules = { accept, multiple, maxFiles, maxSize, minSize, allowDuplicates, validate };

    // What the callbacks below need, kept fresh without making them new functions. `held` is the list as the next
    // arrival should see it: two arrivals before a render must both count. A controlled list can't be known before
    // its parent has rendered, so there it is only ever the last `value`.
    const latest = useRef({ rules, files, held: files, controlled: value !== undefined, disabled, directories, onFiles, setFiles });

    useInsertionEffect(() => {
        latest.current = { rules, files, held: files, controlled: value !== undefined, disabled, directories, onFiles, setFiles };
    });

    const inputRef = useRef<HTMLInputElement>(null);
    const folderRef = useRef<HTMLInputElement>(null);

    // A drop is read after the browser has handed over its folders, and by then the zone may be gone.
    const alive = useRef(false);

    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
        };
    }, []);

    const receive = useCallback((incoming: File[], earlier: readonly FileRejection[], source: FileSource) => {
        const now = latest.current;
        if (now.disabled) return;

        const { accepted, rejected } = filterFiles(incoming, now.held, now.rules);
        const all = [...earlier, ...rejected];

        if (accepted.length > 0) {
            const next = now.rules.multiple ? [...now.held, ...accepted] : accepted;
            if (!now.controlled) now.held = next;
            now.setFiles(next);
        }

        setRejections(all.length > 0 ? all : NO_REJECTIONS);
        callSafely(now.onFiles, { accepted, rejected: all, source } satisfies FileDropEvent);
    }, []);

    const { ref: targetRef, isOver, info } = useFileDropTarget({
        page,
        enabled: !disabled,
        onDropFiles: (transfer) => {
            // Reads the transfer now, and the folders in it as they arrive.
            readTransfer(transfer, { directories: latest.current.directories })
                .then(({ files: dropped, rejected }) => {
                    if (alive.current) receive(dropped, rejected, "drop");
                })
                .catch(reportError);
        },
        onPasteFiles: paste ? (data) => receive(Array.from(data.files), [], "paste") : undefined,
    });

    const rejecting = isOver && info !== null && wouldReject(info, rules, files.length);

    // A form reset empties the input, so it has to empty the list too.
    useEffect(() => {
        const owner = inputRef.current?.form;
        if (!owner) return;

        const reset = () => {
            latest.current.setFiles(NO_FILES);
            setRejections(NO_REJECTIONS);
        };

        owner.addEventListener("reset", reset);
        return () => owner.removeEventListener("reset", reset);
    }, []);

    useEffect(() => syncInput(inputRef.current, files), [files]);

    const pick = (event: ChangeEvent<HTMLInputElement>) => {
        const input = event.currentTarget;

        // A folder from the picker is tidied as a dropped one is: no clutter, and in name order.
        const picked = Array.from(input.files ?? []);
        receive(input === folderRef.current ? tidyFolderFiles(picked) : picked, NO_REJECTIONS, "pick");

        // A folder is picked again with the same value: forget it. The file input holds whatever the picker gave
        // it, taken or not: make it hold what is kept.
        if (input === folderRef.current) input.value = "";
        syncInput(inputRef.current, latest.current.held);
    };

    const open = useCallback((options?: { directory?: boolean }) => {
        if (latest.current.disabled) return;

        const input = options?.directory ? folderRef.current : inputRef.current;

        if (!input) {
            reportError(new Error("A folder picker needs <FileDrop directories>."));
            return;
        }

        input.click();
    }, []);

    const remove = useCallback((file: File) => {
        const now = latest.current;
        const next = now.held.filter((held) => held !== file);
        if (next.length === now.held.length) return;

        if (!now.controlled) now.held = next;
        now.setFiles(next);
    }, []);

    const clearRejections = useCallback(() => setRejections(NO_REJECTIONS), []);

    const clear = useCallback(() => {
        const now = latest.current;

        if (now.held.length > 0) {
            if (!now.controlled) now.held = NO_FILES;
            now.setFiles(NO_FILES);
        }

        setRejections(NO_REJECTIONS);
    }, []);

    const context = useMemo<FileDropContextValue>(
        () => ({ files, rejections, isDragging: isOver, isRejecting: rejecting, disabled, open, remove, clear, clearRejections }),
        [files, rejections, isOver, rejecting, disabled, open, remove, clear, clearRejections],
    );

    const zoneRef = useMemo(() => mergeRefs<HTMLElement>(ref as Ref<HTMLElement> | undefined, targetRef), [ref, targetRef]);

    const Comp: ElementType = asChild ? Slot : "div";

    return (
        <FileDropContext value={context}>
            <Comp
                data-slot="file-drop"
                {...rest}
                ref={zoneRef}
                data-dragging={isOver ? "" : undefined}
                data-rejecting={rejecting ? "" : undefined}
                data-disabled={disabled ? "" : undefined}
                data-filled={files.length > 0 ? "" : undefined}
            >
                {children}
            </Comp>

            {/* Beside the zone, not in it: with `asChild` the zone's element is the child's, and has no room for more. */}
            <input
                data-slot="file-drop-input"
                ref={inputRef}
                type="file"
                name={name}
                form={form}
                required={required}
                multiple={multiple}
                accept={acceptAttribute(accept)}
                capture={capture}
                disabled={disabled}
                tabIndex={-1}
                aria-hidden="true"
                className={INPUT_CLASSES}
                onChange={pick}
            />

            {directories && (
                <input
                    data-slot="file-drop-input"
                    ref={folderRef}
                    type="file"
                    {...{ webkitdirectory: "" }}
                    disabled={disabled}
                    tabIndex={-1}
                    aria-hidden="true"
                    className={INPUT_CLASSES}
                    onChange={pick}
                />
            )}
        </FileDropContext>
    );
}

FileDrop.displayName = "FileDrop";

/* -------------------------------------------------------------------------- */
/*  FileDrop.Trigger                                                          */
/* -------------------------------------------------------------------------- */

export interface FileDropTriggerProps extends ComponentProps<"button"> {
    /** Open the folder picker, to choose a folder in place of files. It needs `directories` on `<FileDrop>`. @default false */
    directory?: boolean;

    /** Render as the one child element, for a button of your own, or a bigger target. @default false */
    asChild?: boolean;
}

/**
 * The button that opens the file picker. It is how a keyboard or screen reader user adds files, and how anyone
 * does on a phone, so it should always be there. It can be as large as you like: `<FileDrop.Trigger
 * className="block w-full">` makes the whole zone a button.
 *
 * @example
 * <FileDrop directories>
 *     <FileDrop.Trigger>Choose files</FileDrop.Trigger>
 *     <FileDrop.Trigger directory>Choose a folder</FileDrop.Trigger>
 * </FileDrop>
 */
function FileDropTrigger({ directory = false, asChild = false, disabled: disabledProp, onClick, ...rest }: FileDropTriggerProps) {
    const { open, disabled: zoneDisabled } = useFileDropContext("FileDrop.Trigger");
    const disabled = zoneDisabled || !!disabledProp;

    const Comp: ElementType = asChild ? Slot : "button";

    return (
        <Comp
            data-slot="file-drop-trigger"
            type={asChild ? undefined : "button"}
            {...rest}
            disabled={asChild ? undefined : disabled}
            aria-disabled={asChild && disabled ? true : undefined}
            data-disabled={disabled ? "" : undefined}
            onClick={chain(onClick, () => open({ directory }))}
        />
    );
}

FileDropTrigger.displayName = "FileDrop.Trigger";

/* -------------------------------------------------------------------------- */
/*  FileDrop.Indicator                                                        */
/* -------------------------------------------------------------------------- */

export interface FileDropIndicatorProps extends ComponentProps<"div"> {
    /**
     * When it is shown. `"dragging"` is whenever files are over the zone, `"accepting"` is when none of them look
     * like they'll be turned away, `"rejecting"` is when some do.
     *
     * @default "dragging"
     */
    when?: "dragging" | "accepting" | "rejecting";

    /** Keep it in the page when it isn't shown, with `data-active` off, to animate it in and out. @default false */
    forceMount?: boolean;

    /** Render as the one child element. @default false */
    asChild?: boolean;
}

/**
 * Something that is only there while files are being dragged over the zone: a "Drop to upload" message, or a
 * covering overlay with `<FileDrop page>`. Use two, with `when`, to say something else when the files won't be taken.
 *
 * @example
 * <FileDrop page accept="image/*">
 *     <FileDrop.Indicator className="fixed inset-0 grid place-items-center bg-white/80">Drop to upload</FileDrop.Indicator>
 *     <FileDrop.Indicator when="rejecting" className="fixed inset-x-0 top-0">Only pictures, please</FileDrop.Indicator>
 * </FileDrop>
 */
function FileDropIndicator({ when = "dragging", forceMount = false, asChild = false, ...rest }: FileDropIndicatorProps) {
    const { isDragging, isRejecting } = useFileDropContext("FileDrop.Indicator");

    const active = when === "rejecting" ? isRejecting : when === "accepting" ? isDragging && !isRejecting : isDragging;
    if (!active && !forceMount) return null;

    const Comp: ElementType = asChild ? Slot : "div";

    return <Comp data-slot="file-drop-indicator" {...rest} data-active={active ? "" : undefined} />;
}

FileDropIndicator.displayName = "FileDrop.Indicator";

FileDrop.Trigger = FileDropTrigger;
FileDrop.Indicator = FileDropIndicator;

export { FileDrop, FileDropTrigger, FileDropIndicator, useFileDrop };
export type { UseFileDropResult };
export type { FileAccept, FileRejectReason, FileRejection, FileSource, FileValidation } from "@/lib/tools/files.tools";
export { formatFileSize, matchesAccept } from "@/lib/tools/files.tools";
