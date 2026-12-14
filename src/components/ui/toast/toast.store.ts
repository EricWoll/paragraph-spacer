import type { CSSProperties, MouseEvent, ReactNode } from "react";

/*
 * The toast store has no React in it at run time (only types), so `toast()`
 * works from anywhere on the client: an event handler, a fetch wrapper, a
 * WebSocket callback, a plain module. <Toaster> subscribes to it.
 */

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

export type ToastId = string | number;

export type ToastType =
    | "default"
    | "success"
    | "error"
    | "warning"
    | "info"
    | "loading";

export type ToastPosition =
    | "top-left"
    | "top-center"
    | "top-right"
    | "bottom-left"
    | "bottom-center"
    | "bottom-right";

/** Why a toast went away. Passed to `onClose`. */
export type ToastCloseReason =
    /** Its duration ran out. */
    | "timeout"
    /** The close button, or `dismiss()` from inside a custom toast. */
    | "user"
    /** Dragged away. */
    | "swipe"
    /** Escape while it had focus. */
    | "escape"
    /** Its action button was pressed. */
    | "action"
    /** Its cancel button was pressed. */
    | "cancel"
    /** `toast.dismiss()` was called. */
    | "api"
    /** Pushed out by newer toasts (`overflow="evict"`). */
    | "evicted";

/** Class names for each part of the default toast. All optional. */
export interface ToastClassNames {
    /** The outer `<li>` (`data-slot="toast"`): it is placed and stacked by the Toaster, the rest is yours. */
    toast?: string;
    /** The card inside it (`toast-card`): background, border, radius, shadow. */
    card?: string;
    /** The row inside the card (`toast-content`). */
    content?: string;
    icon?: string;
    /** The column holding the title and description. */
    body?: string;
    title?: string;
    description?: string;
    /** The wrapper around the action and cancel buttons. */
    actions?: string;
    action?: string;
    cancel?: string;
    close?: string;
    /** The "×3" badge shown for duplicates. */
    count?: string;
    /** The countdown bar. */
    progress?: string;
}

export interface ToastActionOptions {
    label: ReactNode;

    /**
     * Runs on click. The toast closes afterwards; call `event.preventDefault()`
     * to keep it open (a "Retry" that shows a spinner, say).
     */
    onClick?: (event: MouseEvent<HTMLElement>, toast: ToastRecord) => void;

    /** Render a link instead of a button. */
    href?: string;
}

export interface ToastCancelOptions {
    label: ReactNode;

    /** Runs on click. The toast always closes afterwards. */
    onClick?: (event: MouseEvent<HTMLElement>, toast: ToastRecord) => void;
}

/** What a `toast.custom()` render function receives. */
export interface ToastRenderContext {
    toast: ToastRecord;
    /** Close this toast. @default reason "user" */
    dismiss: (reason?: ToastCloseReason) => void;
    /** Change this toast in place (merges). */
    update: (patch: ToastPatch) => void;
}

export interface ToastOptions {
    /**
     * Name a toast to update it instead of stacking a new one. Calling
     * `toast()` again with a live id *replaces* its content in place (it keeps
     * its spot in the stack, and its timer restarts).
     */
    id?: ToastId;

    title?: ReactNode;

    description?: ReactNode;

    /** @default "default" */
    type?: ToastType;

    /** Replace the icon for this toast, or pass `false` for none. */
    icon?: ReactNode | false;

    /**
     * How long it stays, in ms. `Infinity` keeps it until it is dismissed.
     * Left out, the duration is worked out from the `<Toaster>`'s `duration`:
     * by default 4 s, longer for errors, toasts with an action, and long
     * text, and endless for `"loading"`.
     */
    duration?: number;

    /** A button. Pressing it closes the toast. */
    action?: ToastActionOptions;

    /** A second, quieter button. */
    cancel?: ToastCancelOptions;

    /** Where it appears. @default the Toaster's `position` */
    position?: ToastPosition;

    /** Show a close button. @default the Toaster's `closeButton` */
    closeButton?: boolean;

    /**
     * Whether people can close it themselves (swipe, Escape, close button).
     * @default true
     */
    dismissible?: boolean;

    /**
     * Interrupt screen readers instead of waiting for a pause. Errors always
     * do. Use sparingly. @default false
     */
    important?: boolean;

    /** Show the countdown bar. @default the Toaster's `progress` */
    progress?: boolean;

    /**
     * If a live toast with the same type, title and description already
     * exists, count it ("×2") and restart its timer instead of stacking
     * another. @default false
     */
    dedupe?: boolean;

    /** Called once when it starts closing, with the reason. */
    onClose?: (toast: ToastRecord, reason: ToastCloseReason) => void;

    className?: string;

    classNames?: ToastClassNames;

    style?: CSSProperties;

    /** Anything you like. Read it back in a custom renderer or `useToasts()`. */
    data?: unknown;
}

/** Fields `toast.update()` can change. Merges into the existing toast. */
export type ToastPatch = Omit<ToastOptions, "id">;

export type ToastRender = (context: ToastRenderContext) => ReactNode;

/** A toast as it is stored: every default resolved. Don't build these yourself. */
export interface ToastRecord {
    readonly id: ToastId;
    readonly type: ToastType;
    readonly title: ReactNode;
    readonly description: ReactNode;
    readonly icon: ReactNode | false | undefined;
    readonly action: ToastActionOptions | undefined;
    readonly cancel: ToastCancelOptions | undefined;
    readonly render: ToastRender | undefined;
    readonly position: ToastPosition | undefined;
    readonly closeButton: boolean | undefined;
    readonly dismissible: boolean;
    readonly important: boolean;
    readonly progress: boolean | undefined;
    readonly dedupe: boolean;
    readonly onClose: ToastOptions["onClose"];
    readonly className: string | undefined;
    readonly classNames: ToastClassNames | undefined;
    readonly style: CSSProperties | undefined;
    readonly data: unknown;

    /** The duration you asked for, if any. */
    readonly durationOption: number | undefined;

    /** The duration in use, in ms. `Infinity` means it stays. */
    readonly duration: number;

    /** Bumps whenever the toast is replaced, updated or duplicated. */
    readonly revision: number;

    /** 1, or how many times a `dedupe` toast has fired. */
    readonly count: number;

    readonly state: "open" | "closing";

    /** Waiting for room (`overflow="queue"`). Not shown, timer not running. */
    readonly queued: boolean;

    readonly closeReason: ToastCloseReason | undefined;

    /** `Date.now()` when it was first shown. */
    readonly createdAt: number;
}

export interface ToastSnapshot {
    /** Oldest first. Includes toasts that are closing or queued. */
    readonly toasts: readonly ToastRecord[];

    /** True while the timers are held (hover, focus, drag, hidden tab, `toast.pause()`). */
    readonly paused: boolean;
}

export interface ToastStoreConfig {
    /**
     * Default duration for toasts that don't set one. `"auto"` scales with the
     * type and the amount of text.
     */
    duration: number | "auto";

    /** Most toasts shown at once, per position. */
    limit: number;

    /** What happens to toasts beyond `limit`: push out the oldest, or wait in line. */
    overflow: "evict" | "queue";

    /** Where toasts without a `position` go (used to apply `limit` per position). */
    position: ToastPosition;
}

export interface ToastStore {
    getSnapshot: () => ToastSnapshot;
    getServerSnapshot: () => ToastSnapshot;
    subscribe: (listener: () => void) => () => void;

    /** Show a toast, or replace the live one with the same `id`. Returns its id. */
    add: (input: ToastOptions & { render?: ToastRender }) => ToastId;

    /** Merge changes into a live toast. Returns false if there isn't one. */
    update: (id: ToastId, patch: ToastPatch) => boolean;

    /** Close one toast, or every toast when no id is given. */
    dismiss: (id?: ToastId, reason?: ToastCloseReason) => void;

    /** Delete a toast right now, skipping its exit animation. <Toaster> calls this. */
    remove: (id: ToastId) => void;

    /** Hold every timer. Several reasons can hold at once; all must be released. */
    pause: (reason?: string) => void;
    resume: (reason?: string) => void;

    configure: (config: Partial<ToastStoreConfig>) => void;
    getConfig: () => ToastStoreConfig;
    get: (id: ToastId) => ToastRecord | undefined;
}

/* -------------------------------------------------------------------------- */
/*  Defaults and duration                                                     */
/* -------------------------------------------------------------------------- */

const DEFAULT_CONFIG: ToastStoreConfig = {
    duration: "auto",
    limit: 3,
    overflow: "evict",
    position: "bottom-right",
};

/** If the exit animation never reports back, delete the toast anyway. */
const REMOVE_FALLBACK_MS = 1000;

const EMPTY_SNAPSHOT: ToastSnapshot = Object.freeze({
    toasts: Object.freeze([]) as readonly ToastRecord[],
    paused: false,
});

function textLength(node: ReactNode): number {
    return typeof node === "string" || typeof node === "number"
        ? String(node).length
        : 0;
}

/**
 * About four seconds, plus roughly the time to read what's beyond the first
 * 40 characters (a slow ~15 characters a second). Errors and toasts with a
 * button get longer because people have to act on them.
 */
function autoDuration(
    type: ToastType,
    title: ReactNode,
    description: ReactNode,
    hasAction: boolean,
): number {
    if (type === "loading") return Infinity;

    const base = type === "error" ? 6000 : hasAction ? 8000 : 4000;
    const reading = Math.max(0, textLength(title) + textLength(description) - 40) * 65;

    return Math.min(base + reading, 15000);
}

/**
 * The longest delay `setTimeout` accepts (2^31 - 1 ms, about 24.8 days). A
 * longer one overflows and fires at once, so anything beyond it is treated as
 * "stays until dismissed" instead.
 */
const MAX_TIMER_MS = 2 ** 31 - 1;

function resolveDuration(
    option: number | undefined,
    type: ToastType,
    title: ReactNode,
    description: ReactNode,
    hasAction: boolean,
    config: ToastStoreConfig,
): number {
    let duration: number;

    if (option !== undefined && option > 0) duration = option;
    else if (type === "loading") duration = Infinity;
    else if (config.duration !== "auto" && config.duration > 0) duration = config.duration;
    else duration = autoDuration(type, title, description, hasAction);

    return duration > MAX_TIMER_MS ? Infinity : duration;
}

/** A limit is a whole number of at least 1. Anything else (NaN, 0, a negative) keeps `fallback`. */
function normalizeLimit(limit: number | undefined, fallback: number): number {
    if (limit === undefined || Number.isNaN(limit)) return fallback;

    return Math.max(1, Math.floor(limit));
}

/* -------------------------------------------------------------------------- */
/*  Store                                                                     */
/* -------------------------------------------------------------------------- */

interface TimerState {
    revision: number;
    duration: number;
    remaining: number;
    startedAt: number;
    handle: ReturnType<typeof setTimeout> | undefined;
}

const now = () =>
    typeof performance !== "undefined" ? performance.now() : Date.now();

/**
 * Creates an independent store. The default `toast` and `<Toaster>` share one;
 * make your own for tests, or for a second toaster that must not see the
 * first one's toasts.
 */
export function createToastStore(
    initial: Partial<ToastStoreConfig> = {},
): ToastStore {
    let config: ToastStoreConfig = {
        ...DEFAULT_CONFIG,
        ...initial,
        limit: normalizeLimit(initial.limit, DEFAULT_CONFIG.limit),
    };
    let records: readonly ToastRecord[] = [];
    let snapshot: ToastSnapshot = { toasts: records, paused: false };
    let counter = 0;

    const listeners = new Set<() => void>();
    const pauseReasons = new Set<string>();
    const timers = new Map<ToastId, TimerState>();
    const removalTimers = new Map<ToastId, ReturnType<typeof setTimeout>>();

    // Toasts created in the current task. Nothing has been painted yet, so
    // one that is closed right away (a burst of 500 evicting each other) has
    // no exit to play: it is deleted outright instead of being rendered.
    const fresh = new Set<ToastId>();

    // The toast most recently added, replaced or updated. In "evict" mode it is
    // the one that must be seen, so it is never the one evicted (a promise toast
    // that has just settled is old by id but new to the reader).
    let latest: ToastId | undefined;

    const get = (id: ToastId) => records.find((record) => record.id === id);

    /* -- notifying ------------------------------------------------------- */

    const publish = () => {
        snapshot = { toasts: records, paused: pauseReasons.size > 0 };
        for (const listener of [...listeners]) listener();
    };

    // A listener may call toast() from inside onClose, so run them after we're done.
    const notifyClose = (record: ToastRecord, reason: ToastCloseReason) => {
        if (!record.onClose) return;

        queueMicrotask(() => {
            try {
                record.onClose?.(record, reason);
            } catch (error) {
                console.error(error);
            }
        });
    };

    /* -- timers ---------------------------------------------------------- */

    const startTimer = (id: ToastId, timer: TimerState) => {
        timer.startedAt = now();
        timer.handle = setTimeout(() => {
            timers.delete(id);
            if (beginClose(id, "timeout")) commit();
        }, timer.remaining);
    };

    const stopTimer = (id: ToastId) => {
        const timer = timers.get(id);
        if (!timer) return;

        clearTimeout(timer.handle);
        timers.delete(id);
    };

    const syncTimers = () => {
        const held = pauseReasons.size > 0;
        const live = new Set<ToastId>();

        for (const record of records) {
            const running =
                record.state === "open" &&
                !record.queued &&
                Number.isFinite(record.duration);

            if (!running) continue;

            live.add(record.id);

            let timer = timers.get(record.id);

            // A new toast, or one that was replaced/updated: start from the full duration.
            if (
                !timer ||
                timer.revision !== record.revision ||
                timer.duration !== record.duration
            ) {
                clearTimeout(timer?.handle);
                timer = {
                    revision: record.revision,
                    duration: record.duration,
                    remaining: record.duration,
                    startedAt: 0,
                    handle: undefined,
                };
                timers.set(record.id, timer);
            }

            if (!held && timer.handle === undefined) startTimer(record.id, timer);
        }

        for (const id of [...timers.keys()]) {
            if (!live.has(id)) stopTimer(id);
        }
    };

    /* -- closing --------------------------------------------------------- */

    /** Marks a toast closing (or deletes it if it never showed). Returns whether anything changed. */
    function beginClose(id: ToastId, reason: ToastCloseReason): boolean {
        const record = get(id);
        if (!record || record.state === "closing") return false;

        stopTimer(id);
        notifyClose(record, reason);

        if (record.queued || fresh.has(id)) {
            records = records.filter((r) => r.id !== id);
            return true;
        }

        records = records.map((r) =>
            r.id === id ? { ...r, state: "closing", closeReason: reason } : r,
        );

        clearTimeout(removalTimers.get(id));
        removalTimers.set(
            id,
            setTimeout(() => remove(id), REMOVE_FALLBACK_MS),
        );

        return true;
    }

    /* -- limit: evict or queue ------------------------------------------- */

    const applyLimit = () => {
        const groups = new Map<ToastPosition, ToastRecord[]>();

        for (const record of records) {
            if (record.state !== "open") continue;

            const position = record.position ?? config.position;
            const group = groups.get(position);

            if (group) group.push(record);
            else groups.set(position, [record]);
        }

        const queued = new Set<ToastId>();
        const evicting = config.overflow === "evict";

        for (const group of groups.values()) {
            // A toast that stays until dismissed (a loading one) is never evicted, and a
            // newcomer doesn't push it out. The newest transient toast is always shown,
            // so persistent ones filling the limit can't swallow it: the limit is soft there.
            const protectedId = evicting
                ? group.find((record) => record.id === latest && Number.isFinite(record.duration))?.id
                : undefined;

            let open = group;

            if (evicting && open.length > config.limit) {
                let excess = open.length - config.limit;

                for (const record of open) {
                    if (excess <= 0) break;

                    if (Number.isFinite(record.duration) && record.id !== protectedId) {
                        beginClose(record.id, "evicted");
                        excess -= 1;
                    }
                }

                open = open.filter((record) => get(record.id)?.state === "open");
            }

            open.forEach((record, index) => {
                if (index >= config.limit && record.id !== protectedId) queued.add(record.id);
            });
        }

        if (records.some((r) => r.state === "open" && r.queued !== queued.has(r.id))) {
            records = records.map((r) =>
                r.state === "open" && r.queued !== queued.has(r.id)
                    ? { ...r, queued: queued.has(r.id) }
                    : r,
            );
        }
    };

    function commit() {
        applyLimit();
        syncTimers();
        publish();
    }

    function remove(id: ToastId) {
        clearTimeout(removalTimers.get(id));
        removalTimers.delete(id);
        stopTimer(id);

        if (!get(id)) return;

        records = records.filter((record) => record.id !== id);
        commit();
    }

    /* -- building records ------------------------------------------------ */

    const build = (
        id: ToastId,
        input: ToastOptions & { render?: ToastRender },
        previous: ToastRecord | undefined,
        extra: { count: number; revision: number },
    ): ToastRecord => {
        const type = input.type ?? "default";

        return {
            id,
            type,
            title: input.title,
            description: input.description,
            icon: input.icon,
            action: input.action,
            cancel: input.cancel,
            render: input.render,
            position: input.position,
            closeButton: input.closeButton,
            dismissible: input.dismissible ?? true,
            important: input.important ?? false,
            progress: input.progress,
            dedupe: input.dedupe ?? false,
            onClose: input.onClose,
            className: input.className,
            classNames: input.classNames,
            style: input.style,
            data: input.data,
            durationOption: input.duration,
            duration: resolveDuration(
                input.duration,
                type,
                input.title,
                input.description,
                Boolean(input.action),
                config,
            ),
            revision: extra.revision,
            count: extra.count,
            state: "open",
            queued: previous?.queued ?? false,
            closeReason: undefined,
            createdAt: previous?.createdAt ?? Date.now(),
        };
    };

    const sameContent = (
        record: ToastRecord,
        input: ToastOptions & { render?: ToastRender },
    ) =>
        record.state === "open" &&
        record.type === (input.type ?? "default") &&
        Object.is(record.title, input.title) &&
        Object.is(record.description, input.description) &&
        record.render === input.render;

    /* -- public ---------------------------------------------------------- */

    const add: ToastStore["add"] = (input) => {
        let existing = input.id !== undefined ? get(input.id) : undefined;

        // Same content, asked to dedupe: count it.
        if (!existing && input.dedupe) {
            existing = records.find(
                (record) => record.dedupe && sameContent(record, input),
            );

            if (existing) {
                const bumped = build(existing.id, input, existing, {
                    count: existing.count + 1,
                    revision: existing.revision + 1,
                });

                records = records.map((r) => (r.id === existing!.id ? bumped : r));
                latest = existing.id;
                commit();

                return existing.id;
            }
        }

        // A closing toast with this id is being replaced: let go of the old one.
        if (existing?.state === "closing") {
            clearTimeout(removalTimers.get(existing.id));
            removalTimers.delete(existing.id);
            records = records.filter((r) => r.id !== existing!.id);
            existing = undefined;
        }

        if (existing) {
            const replaced = build(existing.id, input, existing, {
                count: 1,
                revision: existing.revision + 1,
            });

            records = records.map((r) => (r.id === existing!.id ? replaced : r));
            latest = existing.id;
            commit();

            return existing.id;
        }

        let id = input.id;

        if (id === undefined) {
            do counter += 1;
            while (get(counter));
            id = counter;
        }

        records = [...records, build(id, input, undefined, { count: 1, revision: 0 })];

        fresh.add(id);
        setTimeout(() => fresh.delete(id), 0);
        latest = id;

        commit();

        return id;
    };

    const update: ToastStore["update"] = (id, patch) => {
        const previous = get(id);
        if (!previous || previous.state === "closing") return false;

        const merged: ToastOptions & { render?: ToastRender } = {
            title: "title" in patch ? patch.title : previous.title,
            description: "description" in patch ? patch.description : previous.description,
            type: "type" in patch ? patch.type : previous.type,
            icon: "icon" in patch ? patch.icon : previous.icon,
            action: "action" in patch ? patch.action : previous.action,
            cancel: "cancel" in patch ? patch.cancel : previous.cancel,
            position: "position" in patch ? patch.position : previous.position,
            closeButton: "closeButton" in patch ? patch.closeButton : previous.closeButton,
            dismissible: "dismissible" in patch ? patch.dismissible : previous.dismissible,
            important: "important" in patch ? patch.important : previous.important,
            progress: "progress" in patch ? patch.progress : previous.progress,
            dedupe: "dedupe" in patch ? patch.dedupe : previous.dedupe,
            onClose: "onClose" in patch ? patch.onClose : previous.onClose,
            className: "className" in patch ? patch.className : previous.className,
            classNames: "classNames" in patch ? patch.classNames : previous.classNames,
            style: "style" in patch ? patch.style : previous.style,
            data: "data" in patch ? patch.data : previous.data,
            duration: "duration" in patch ? patch.duration : previous.durationOption,
            render: previous.render,
        };

        const next = build(id, merged, previous, {
            count: previous.count,
            revision: previous.revision + 1,
        });

        records = records.map((r) => (r.id === id ? next : r));
        latest = id;
        commit();

        return true;
    };

    const dismiss: ToastStore["dismiss"] = (id, reason = "api") => {
        let changed = false;

        if (id === undefined) {
            for (const record of [...records]) {
                changed = beginClose(record.id, reason) || changed;
            }
        } else {
            changed = beginClose(id, reason);
        }

        if (changed) commit();
    };

    const pause: ToastStore["pause"] = (reason = "manual") => {
        if (pauseReasons.has(reason)) return;

        const wasRunning = pauseReasons.size === 0;
        pauseReasons.add(reason);

        if (wasRunning) {
            // Freeze every timer, remembering how much time it had left.
            const stamp = now();

            for (const timer of timers.values()) {
                if (timer.handle === undefined) continue;

                timer.remaining = Math.max(0, timer.remaining - (stamp - timer.startedAt));
                clearTimeout(timer.handle);
                timer.handle = undefined;
            }

            publish();
        }
    };

    const resume: ToastStore["resume"] = (reason = "manual") => {
        if (!pauseReasons.delete(reason) || pauseReasons.size > 0) return;

        for (const [id, timer] of timers) {
            if (timer.handle === undefined) startTimer(id, timer);
        }

        publish();
    };

    const configure: ToastStore["configure"] = (partial) => {
        const next: ToastStoreConfig = {
            ...config,
            ...partial,
            limit: normalizeLimit(partial.limit, config.limit),
        };

        if (
            next.duration === config.duration &&
            next.limit === config.limit &&
            next.overflow === config.overflow &&
            next.position === config.position
        ) {
            return;
        }

        config = next;
        commit();
    };

    return {
        getSnapshot: () => snapshot,
        getServerSnapshot: () => EMPTY_SNAPSHOT,
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        add,
        update,
        dismiss,
        remove,
        pause,
        resume,
        configure,
        getConfig: () => config,
        get,
    };
}

/* -------------------------------------------------------------------------- */
/*  The toast() function                                                      */
/* -------------------------------------------------------------------------- */

export type ToastMessage = ReactNode | ToastOptions | Error;

export type ToastPromiseMessage<Value> =
    | ToastMessage
    | ((value: Value) => ToastMessage);

export interface ToastPromiseOptions<Value>
    extends Omit<ToastOptions, "title" | "type"> {
    /** Shown while waiting. Text, or options for the loading toast. */
    loading: ToastMessage;

    /** Shown when it resolves. Text, options, or a function of the result. Leave out to just close the toast. */
    success?: ToastPromiseMessage<Value>;

    /** Shown when it rejects. Text, options, or a function of the error. Leave out to just close the toast. */
    error?: ToastPromiseMessage<unknown>;

    /** Runs after either outcome. */
    finally?: () => void;
}

/** The promise you passed in (resolving to the same value), plus the toast's id. */
export type ToastPromise<Value> = Promise<Value> & { id: ToastId };

export interface ToastApi {
    /** Show a toast. The first argument is the title. Returns the toast's id. */
    (message: ToastMessage, options?: ToastOptions): ToastId;

    success: (message: ToastMessage, options?: ToastOptions) => ToastId;
    error: (message: ToastMessage, options?: ToastOptions) => ToastId;
    warning: (message: ToastMessage, options?: ToastOptions) => ToastId;
    info: (message: ToastMessage, options?: ToastOptions) => ToastId;

    /** Shows a spinner and stays until you update or dismiss it. */
    loading: (message: ToastMessage, options?: ToastOptions) => ToastId;

    /** Draw the toast yourself. It still stacks, times out, swipes and announces. */
    custom: (render: ToastRender, options?: ToastOptions) => ToastId;

    /**
     * Follow a promise: a loading toast that becomes a success or error toast.
     * Returns the promise (so you can still `await` it) with the toast's `id`.
     */
    promise: <Value>(
        promise: Promise<Value> | (() => Promise<Value>),
        options: ToastPromiseOptions<Value>,
    ) => ToastPromise<Value>;

    /** Merge changes into a live toast. */
    update: (id: ToastId, patch: ToastPatch) => void;

    /** Close one toast, or all of them. */
    dismiss: (id?: ToastId) => void;

    /** Hold every timer until `resume()`. */
    pause: () => void;
    resume: () => void;

    /** Whether a toast with this id is showing (or waiting to). */
    isActive: (id: ToastId) => boolean;

    /** The store behind this function. */
    store: ToastStore;
}

function isOptions(value: unknown): value is ToastOptions {
    return (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value) &&
        !("$$typeof" in value)
    );
}

function toOptions(message: ToastMessage): ToastOptions {
    // `promise.catch(toast.error)` and `error: (e) => e` hand over an Error: show its message.
    if (message instanceof Error) return { title: message.message || message.name };

    return isOptions(message) ? message : { title: message };
}

/** Builds a `toast` function bound to a store. */
export function createToast(store: ToastStore): ToastApi {
    const show =
        (type: ToastType | undefined) =>
        (message: ToastMessage, options?: ToastOptions) => {
            const input = { ...toOptions(message), ...options };

            return store.add(type ? { ...input, type } : input);
        };

    const promise: ToastApi["promise"] = <Value,>(
        source: Promise<Value> | (() => Promise<Value>),
        options: ToastPromiseOptions<Value>,
    ): ToastPromise<Value> => {
        const { loading, success, error, finally: onFinally, ...shared } = options;

        const id = store.add({
            ...shared,
            ...toOptions(loading),
            type: "loading",
            duration: Infinity,
        });

        const settle = <Arg,>(
            type: ToastType,
            message: ToastPromiseMessage<Arg> | undefined,
            argument: Arg,
        ) => {
            try {
                if (message === undefined) {
                    store.dismiss(id, "api");
                    return;
                }

                const resolved = typeof message === "function" ? message(argument) : message;

                // `id` replaces the loading toast in place.
                store.add({ ...shared, ...toOptions(resolved), type, id });
            } catch (thrown) {
                // A message function that throws must not leave the spinner up for ever,
                // or stop `finally` from running.
                console.error(thrown);
                store.dismiss(id, "api");
            }
        };

        let pending: Promise<Value>;

        try {
            pending = Promise.resolve(typeof source === "function" ? source() : source);
        } catch (thrown) {
            pending = Promise.reject(thrown);
        }

        const followed = pending.then(
            (value) => {
                settle("success", success, value);
                onFinally?.();
                return value;
            },
            (reason: unknown) => {
                settle("error", error, reason);
                onFinally?.();
                throw reason;
            },
        );

        // The toast is how a rejection is shown. A caller who awaits still gets it.
        followed.catch(() => {});

        return Object.assign(followed, { id });
    };

    return Object.assign(show(undefined), {
        success: show("success"),
        error: show("error"),
        warning: show("warning"),
        info: show("info"),
        loading: show("loading"),
        custom: (render: ToastRender, options?: ToastOptions) =>
            store.add({ ...options, render }),
        promise,
        update: (id: ToastId, patch: ToastPatch) => void store.update(id, patch),
        dismiss: (id?: ToastId) => store.dismiss(id, "api"),
        pause: () => store.pause("manual"),
        resume: () => store.resume("manual"),
        isActive: (id: ToastId) => store.get(id)?.state === "open",
        store,
    });
}

/* -------------------------------------------------------------------------- */
/*  The default instance                                                      */
/* -------------------------------------------------------------------------- */

/** The store shared by the default `toast` and `<Toaster>`. */
export const defaultToastStore = createToastStore();

/**
 * Show a toast from anywhere on the client. Needs a `<Toaster />` mounted
 * once, near the root.
 *
 * @example
 * toast("Saved");
 * toast.success("Profile updated", { description: "Changes are live." });
 * toast.error("Couldn't save", { action: { label: "Retry", onClick: save } });
 *
 * @example
 * // A toast that follows a promise.
 * toast.promise(upload(file), {
 *     loading: "Uploading…",
 *     success: (result) => `Uploaded ${result.name}`,
 *     error: "Upload failed",
 * });
 *
 * @example
 * // Name a toast to update it later instead of stacking a new one.
 * toast.loading("Syncing…", { id: "sync" });
 * toast.success("Synced", { id: "sync" });
 */
export const toast: ToastApi = createToast(defaultToastStore);
