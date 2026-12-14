"use client";

import {
    useEffect,
    useEffectEvent,
    useLayoutEffect,
    useState,
    useSyncExternalStore,
    type RefObject,
} from "react";

import {
    defaultToastStore,
    type ToastRecord,
    type ToastStore,
} from "@/components/ui/toast/toast.store";

/* -------------------------------------------------------------------------- */
/*  useToasts                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Every toast in the store, oldest first, including ones that are closing or
 * queued (check `state` and `queued`). Re-renders when any of them change.
 * Use it for a notification badge, a custom viewport, or tests.
 *
 * @example
 * const toasts = useToasts();
 * const live = toasts.filter((t) => t.state === "open" && !t.queued);
 */
export function useToasts(
    store: ToastStore = defaultToastStore,
): readonly ToastRecord[] {
    return useSyncExternalStore(
        store.subscribe,
        () => store.getSnapshot().toasts,
        () => store.getServerSnapshot().toasts,
    );
}

/* -------------------------------------------------------------------------- */
/*  useToasterHost                                                            */
/* -------------------------------------------------------------------------- */

/** `:modal` is missing from some test DOMs (jsdom): there, any open dialog counts. */
function isModal(dialog: HTMLDialogElement): boolean {
    try {
        return dialog.matches(":modal");
    } catch {
        return dialog.open;
    }
}

/**
 * Makes the element toasts render into, and keeps it where it can be used.
 *
 * It lives at the end of `<body>`, except while a modal `<dialog>` is open:
 * the browser makes everything outside a modal dialog inert, toasts included,
 * so you couldn't press their buttons. Then it moves *inside* the dialog (and
 * back when the dialog closes). `onMoved` runs after each move.
 *
 * Returns `null` until mounted, so nothing renders on the server.
 */
export function useToasterHost(onMoved: () => void): HTMLElement | null {
    const [host, setHost] = useState<HTMLElement | null>(null);
    const handleMoved = useEffectEvent(onMoved);

    useLayoutEffect(() => {
        const element = document.createElement("div");
        element.dataset.toasterHost = "";
        element.style.display = "contents";

        // Open modals, oldest first. The last one is on top.
        let modals = [
            ...document.querySelectorAll<HTMLDialogElement>("dialog[open]"),
        ].filter(isModal);

        const place = () => {
            modals = modals.filter((dialog) => dialog.isConnected && isModal(dialog));

            const modal = modals.at(-1);
            const parent = modal ?? document.body;

            // A dialog that is removed while open takes the host with it.
            watchRemoval(modal);

            if (element.parentElement === parent) return;

            parent.append(element);
            handleMoved();
        };

        const removalObserver = new MutationObserver(place);

        const watchRemoval = (modal: HTMLDialogElement | undefined) => {
            removalObserver.disconnect();

            if (modal?.parentNode) {
                removalObserver.observe(modal.parentNode, { childList: true });
            }
        };

        // Only the `open` attribute is observed, so unrelated DOM changes cost nothing.
        const openObserver = new MutationObserver((mutations) => {
            for (const { target } of mutations) {
                if (!(target instanceof HTMLDialogElement)) continue;

                modals = modals.filter((dialog) => dialog !== target);
                if (isModal(target)) modals.push(target);
            }

            place();
        });

        openObserver.observe(document, {
            subtree: true,
            attributes: true,
            attributeFilter: ["open"],
        });

        place();
        setHost(element);

        return () => {
            openObserver.disconnect();
            removalObserver.disconnect();
            element.remove();
            setHost(null);
        };
    }, []);

    return host;
}

/* -------------------------------------------------------------------------- */
/*  useStackLayout                                                            */
/* -------------------------------------------------------------------------- */

/**
 * Measures the toasts in a list and writes the numbers the CSS needs, as
 * custom properties: `--h` (its own height) and `--y` (how far to move it
 * when the stack is expanded) on each `<li>`, `--front-h` on the list.
 *
 * It writes properties and never reads them back afterwards, so it can't
 * cause layout thrashing, and it re-runs only when a toast resizes
 * (ResizeObserver) or the set of toasts changes (`signature`). React isn't
 * involved: no state, no re-render.
 */
export function useStackLayout(
    listRef: RefObject<HTMLElement | null>,
    gap: number,
    signature: string,
): void {
    useLayoutEffect(() => {
        const list = listRef.current;
        if (!list) return;

        const measure = () => {
            const items = Array.from(list.children) as HTMLElement[];

            // Read everything first…
            const rows = items.map((item) => ({
                item,
                height:
                    item.querySelector<HTMLElement>("[data-toast-body]")
                        ?.offsetHeight ?? 0,
                closing: item.dataset.state === "closing",
            }));

            // …then write. A closing toast keeps its place and stops taking up room.
            let offset = 0;
            let front = 0;

            for (const row of rows) {
                row.item.style.setProperty("--h", `${row.height}px`);

                if (row.closing) continue;

                if (front === 0) front = row.height;

                row.item.style.setProperty("--y", `${offset}px`);
                offset += row.height + gap;
            }

            list.style.setProperty("--front-h", `${front}px`);
        };

        measure();

        if (typeof ResizeObserver === "undefined") return;

        const observer = new ResizeObserver(measure);

        list.querySelectorAll("[data-toast-body]").forEach((body) =>
            observer.observe(body),
        );

        return () => observer.disconnect();
    }, [listRef, gap, signature]);
}

/* -------------------------------------------------------------------------- */
/*  useSwipeDismiss                                                           */
/* -------------------------------------------------------------------------- */

export type SwipeDirection = "left" | "right" | "up" | "down";

export interface UseSwipeDismissOptions {
    /** Which ways it can be thrown away. */
    directions: readonly SwipeDirection[];

    /** Turn the gesture off. */
    enabled: boolean;

    /** Thrown far enough, or fast enough. */
    onDismiss: () => void;

    /** A drag started (`true`) or ended (`false`). Hold timers while it's true. */
    onActiveChange: (active: boolean) => void;
}

/** Distance, in px, past which a release dismisses. */
const SWIPE_DISTANCE = 56;

/** Speed, in px/ms, past which a short flick dismisses. */
const SWIPE_VELOCITY = 0.3;

/** Movement below this is a click, not a drag. */
const SWIPE_SLOP = 5;

/**
 * Drag-to-dismiss with pointer events (mouse, touch and pen alike).
 *
 * The element follows the pointer through `--swipe-x` and `--swipe-y` (set
 * directly, with no React state, so it runs at the frame rate). It also gets
 * `data-swiping="true"` while dragging. Moving against the allowed directions
 * resists. On release it either flies off (`--exit-x`/`--exit-y`) or springs
 * back. The click that ends a drag is swallowed. Buttons, links and inputs
 * inside the element never start a drag.
 */
export function useSwipeDismiss(
    ref: RefObject<HTMLElement | null>,
    options: UseSwipeDismissOptions,
): void {
    const { directions, enabled } = options;
    const handleDismiss = useEffectEvent(options.onDismiss);
    const handleActive = useEffectEvent(options.onActiveChange);

    const canLeft = directions.includes("left");
    const canRight = directions.includes("right");
    const canUp = directions.includes("up");
    const canDown = directions.includes("down");

    useEffect(() => {
        const element = ref.current;
        if (!element || !enabled) return;

        let pointerId = -1;
        let startX = 0;
        let startY = 0;
        let startTime = 0;
        let x = 0;
        let y = 0;
        let dragging = false;

        const axis = (delta: number, negative: boolean, positive: boolean) => {
            if (delta < 0) return negative ? delta : delta * 0.06;
            return positive ? delta : delta * 0.06;
        };

        const apply = () => {
            element.style.setProperty("--swipe-x", `${x}px`);
            element.style.setProperty("--swipe-y", `${y}px`);
        };

        const reset = () => {
            element.style.removeProperty("--swipe-x");
            element.style.removeProperty("--swipe-y");
            delete element.dataset.swiping;
        };

        const finish = () => {
            pointerId = -1;
            element.removeEventListener("pointermove", move);
            element.removeEventListener("pointerup", up);
            element.removeEventListener("pointercancel", cancel);
        };

        const down = (event: PointerEvent) => {
            if (pointerId !== -1 || event.button !== 0) return;

            if ((event.target as Element).closest("button, a, input, textarea, select, [data-no-swipe]")) {
                return;
            }

            pointerId = event.pointerId;
            startX = event.clientX;
            startY = event.clientY;
            startTime = event.timeStamp;
            x = 0;
            y = 0;
            dragging = false;

            element.addEventListener("pointermove", move);
            element.addEventListener("pointerup", up);
            element.addEventListener("pointercancel", cancel);
        };

        const move = (event: PointerEvent) => {
            if (event.pointerId !== pointerId) return;

            const deltaX = event.clientX - startX;
            const deltaY = event.clientY - startY;

            if (!dragging) {
                if (Math.hypot(deltaX, deltaY) < SWIPE_SLOP) return;

                // Only take over a gesture that goes along an allowed axis.
                const horizontal = Math.abs(deltaX) > Math.abs(deltaY);

                if (horizontal ? !(canLeft || canRight) : !(canUp || canDown)) {
                    finish();
                    return;
                }

                dragging = true;
                element.setPointerCapture(pointerId);
                element.dataset.swiping = "true";
                handleActive(true);
            }

            x = canLeft || canRight ? axis(deltaX, canLeft, canRight) : 0;
            y = canUp || canDown ? axis(deltaY, canUp, canDown) : 0;
            apply();
        };

        const swallowClick = () => {
            const stop = (event: Event) => event.stopPropagation();

            element.addEventListener("click", stop, { capture: true, once: true });
            setTimeout(() => element.removeEventListener("click", stop, true), 0);
        };

        const up = (event: PointerEvent) => {
            if (event.pointerId !== pointerId) return;

            const wasDragging = dragging;
            finish();

            if (!wasDragging) return;

            swallowClick();
            handleActive(false);

            const distance = Math.hypot(x, y);
            const elapsed = Math.max(1, event.timeStamp - startTime);
            const thrown =
                distance >= SWIPE_DISTANCE ||
                (distance > 12 && distance / elapsed >= SWIPE_VELOCITY);

            if (!thrown) {
                reset();
                return;
            }

            // Fly off the way it was going.
            if (Math.abs(x) >= Math.abs(y)) {
                element.style.setProperty(
                    "--exit-x",
                    `${Math.sign(x) * (element.offsetWidth + 24)}px`,
                );
                element.style.setProperty("--exit-y", `${y}px`);
            } else {
                element.style.setProperty("--exit-x", `${x}px`);
                element.style.setProperty(
                    "--exit-y",
                    `${Math.sign(y) * (element.offsetHeight + 24)}px`,
                );
            }

            delete element.dataset.swiping;
            handleDismiss();
        };

        const cancel = (event: PointerEvent) => {
            if (event.pointerId !== pointerId) return;

            const wasDragging = dragging;
            finish();

            if (wasDragging) {
                handleActive(false);
                reset();
            }
        };

        element.addEventListener("pointerdown", down);

        return () => {
            element.removeEventListener("pointerdown", down);
            finish();

            if (dragging) {
                handleActive(false);
                reset();
            }
        };
    }, [ref, enabled, canLeft, canRight, canUp, canDown]);
}

/* -------------------------------------------------------------------------- */
/*  useHotkey                                                                 */
/* -------------------------------------------------------------------------- */

interface ParsedHotkey {
    key: string;
    alt: boolean;
    ctrl: boolean;
    shift: boolean;
    meta: boolean;
}

function parseHotkey(hotkey: string): ParsedHotkey {
    const parts = hotkey
        .split("+")
        .map((part) => part.trim().toLowerCase())
        .filter(Boolean);

    const parsed: ParsedHotkey = {
        key: parts.at(-1) ?? "",
        alt: parts.includes("alt") || parts.includes("option"),
        ctrl: parts.includes("ctrl") || parts.includes("control"),
        shift: parts.includes("shift"),
        meta: parts.includes("meta") || parts.includes("cmd") || parts.includes("command"),
    };

    return parsed;
}

/**
 * Runs `handler` when the combination is pressed anywhere on the page.
 * Write it as `"F8"`, `"Alt+T"` or `"Ctrl+Shift+K"`. Letters and
 * digits match the physical key (`event.code`), so Alt+T works on layouts where
 * Alt changes the typed character. Pass `false` to turn it off.
 */
export function useHotkey(hotkey: string | false, handler: () => boolean | void): void {
    const run = useEffectEvent(handler);

    useEffect(() => {
        if (!hotkey) return;

        const want = parseHotkey(hotkey);

        const onKeyDown = (event: KeyboardEvent) => {
            if (
                event.altKey !== want.alt ||
                event.ctrlKey !== want.ctrl ||
                event.shiftKey !== want.shift ||
                event.metaKey !== want.meta
            ) {
                return;
            }

            // Browser autofill dispatches keydown events with no `key` or `code` at all.
            const key = (event.key ?? "").toLowerCase();
            const code = (event.code ?? "").toLowerCase();

            if (!key && !code) return;

            // `event.code` names the physical key ("KeyT", "Digit1"), which is what Alt+T / Alt+1
            // mean on layouts where Alt changes the typed character (macOS).
            if (
                key !== want.key &&
                code !== want.key &&
                code !== `key${want.key}` &&
                code !== `digit${want.key}`
            ) {
                return;
            }

            if (run() !== false) event.preventDefault();
        };

        document.addEventListener("keydown", onKeyDown);
        return () => document.removeEventListener("keydown", onKeyDown);
    }, [hotkey]);
}
