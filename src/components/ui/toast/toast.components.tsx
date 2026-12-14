// @docs-page
"use client";

import {
    CircleCheck,
    CircleX,
    Info,
    LoaderCircle,
    TriangleAlert,
    X,
} from "lucide-react";
import {
    memo,
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
    type ComponentProps,
    type CSSProperties,
    type FocusEvent,
    type KeyboardEvent,
    type MouseEvent,
    type PointerEvent,
    type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { cn } from "@/lib/tools/cn.tools";
import { Slot } from "@/components/ui/slot/slot.components";
import {
    DEFAULT_LABELS,
    ToastItemContext,
    ToastViewportContext,
    useToastItem,
    useToastViewport,
    type ToastItemContextValue,
    type ToastLabels,
    type ToastViewportContextValue,
} from "@/components/ui/toast/toast.contexts";
import {
    useHotkey,
    useStackLayout,
    useSwipeDismiss,
    useToasterHost,
    type SwipeDirection,
} from "@/components/ui/toast/toast.hooks";
import {
    defaultToastStore,
    type ToastClassNames,
    type ToastCloseReason,
    type ToastPosition,
    type ToastRecord,
    type ToastStore,
    type ToastType,
} from "@/components/ui/toast/toast.store";

export { toast, createToast, createToastStore } from "@/components/ui/toast/toast.store";
export { useToasts, type SwipeDirection } from "@/components/ui/toast/toast.hooks";
export { useToastItem, type ToastLabels } from "@/components/ui/toast/toast.contexts";
export type * from "@/components/ui/toast/toast.store";

/* -------------------------------------------------------------------------- */
/*  Placement                                                                 */
/* -------------------------------------------------------------------------- */

const POSITIONS: readonly ToastPosition[] = [
    "top-left",
    "top-center",
    "top-right",
    "bottom-left",
    "bottom-center",
    "bottom-right",
];

/** Where each list sits. `--dir` is +1 when the stack grows downward, −1 upward. */
const LIST_POSITION: Record<ToastPosition, string> = {
    "top-left":
        "top-(--offset-top) left-(--offset-left) [--dir:1] max-sm:inset-x-(--offset-mobile) max-sm:w-auto",
    "top-center":
        "top-(--offset-top) left-1/2 -translate-x-1/2 [--dir:1] max-sm:inset-x-(--offset-mobile) max-sm:translate-x-0 max-sm:w-auto",
    "top-right":
        "top-(--offset-top) right-(--offset-right) [--dir:1] max-sm:inset-x-(--offset-mobile) max-sm:w-auto",
    "bottom-left":
        "bottom-(--offset-bottom) left-(--offset-left) [--dir:-1] max-sm:inset-x-(--offset-mobile) max-sm:w-auto",
    "bottom-center":
        "bottom-(--offset-bottom) left-1/2 -translate-x-1/2 [--dir:-1] max-sm:inset-x-(--offset-mobile) max-sm:translate-x-0 max-sm:w-auto",
    "bottom-right":
        "bottom-(--offset-bottom) right-(--offset-right) [--dir:-1] max-sm:inset-x-(--offset-mobile) max-sm:w-auto",
};

/** The icons are content; their size, colour and the spinner's turning are styling (`toast-type-icon`). */
const DEFAULT_ICONS: Record<ToastType, ReactNode> = {
    default: null,
    success: <CircleCheck data-slot="toast-type-icon" aria-hidden />,
    error: <CircleX data-slot="toast-type-icon" aria-hidden />,
    warning: <TriangleAlert data-slot="toast-type-icon" aria-hidden />,
    info: <Info data-slot="toast-type-icon" aria-hidden />,
    loading: <LoaderCircle data-slot="toast-type-icon" aria-hidden />,
};

function isFocusVisible(element: Element): boolean {
    try {
        return element.matches(":focus-visible");
    } catch {
        return true;
    }
}

/** Module-level so each toast gets the same array every render (it is a memo prop). */
const SWIPE_DEFAULTS: Record<ToastPosition, readonly SwipeDirection[]> = {
    "top-left": ["left"],
    "top-center": ["up"],
    "top-right": ["right"],
    "bottom-left": ["left"],
    "bottom-center": ["down"],
    "bottom-right": ["right"],
};

/* -------------------------------------------------------------------------- */
/*  Screen reader announcements                                               */
/* -------------------------------------------------------------------------- */

/**
 * Toasts appear and vanish, and a live region that is created together with
 * its text is announced unreliably. So two empty live regions (polite and
 * assertive) stay mounted, and each toast's text is appended to one of them.
 */
function useAnnouncer() {
    const politeRef = useRef<HTMLDivElement>(null);
    const assertiveRef = useRef<HTMLDivElement>(null);

    const announce = useCallback((text: string, assertive: boolean) => {
        const region = (assertive ? assertiveRef : politeRef).current;
        if (!region) return;

        const line = document.createElement("p");
        line.textContent = text;
        region.append(line);

        // Keep the region from growing without bound.
        setTimeout(() => line.remove(), 10_000);
        while (region.childElementCount > 8) region.firstElementChild?.remove();
    }, []);

    return { politeRef, assertiveRef, announce };
}

/* -------------------------------------------------------------------------- */
/*  Toaster                                                                   */
/* -------------------------------------------------------------------------- */

type Offset = number | string;

export interface ToasterProps extends Omit<ComponentProps<"div">, "children"> {
    /** The store to show. Leave out to use the one `toast()` writes to. */
    store?: ToastStore;

    /** Where toasts appear unless a toast says otherwise. @default "bottom-right" */
    position?: ToastPosition;

    /**
     * Most toasts on screen at once, per position. More than this are pushed
     * out or queued (see `overflow`).
     *
     * @default 3
     */
    visibleToasts?: number;

    /**
     * What to do with toasts beyond `visibleToasts`.
     * - `"evict"`: close the oldest one that has a time limit, so the newest
     *   is always seen. A toast set to stay (`duration: Infinity`) is never
     *   evicted.
     * - `"queue"`: hold the new one back until there's room. Nothing is lost,
     *   but it can be a while.
     *
     * @default "evict"
     */
    overflow?: "evict" | "queue";

    /**
     * How long a toast stays, in ms, unless it sets its own. `"auto"` is four
     * seconds plus time to read long text, and more for errors and toasts with
     * a button. `Infinity` keeps everything until dismissed.
     *
     * @default "auto"
     */
    duration?: number | "auto";

    /**
     * - `"stack"`: toasts pile up like a deck and spread out while the pointer
     *   or keyboard focus is on them.
     * - `"list"`: always spread out.
     *
     * @default "stack"
     */
    layout?: "stack" | "list";

    /** Space between spread-out toasts, in px. @default 12 */
    gap?: number;

    /** Distance from the window edge. A number is px. @default 16 */
    offset?: Offset | { top?: Offset; right?: Offset; bottom?: Offset; left?: Offset };

    /** Distance from the edges on small screens (under 640px, where toasts span the width). @default 16 */
    mobileOffset?: Offset;

    /** Width of a toast. A number is px. It is also the CSS variable `--toast-width`. @default "22rem" */
    width?: number | string;

    /** Show a close button on every toast. @default false */
    closeButton?: boolean;

    /** Show a countdown bar on every toast. @default false */
    progress?: boolean;

    /**
     * Which ways a toast can be swiped away. Default depends on the position:
     * right → right, left → left, top → up, bottom → down.
     */
    swipeDirections?: readonly SwipeDirection[];

    /**
     * Pressing this focuses the newest toast, which also spreads the stack and
     * holds the timers. Escape then closes it. `"F8"`, `"Alt+T"`, … or `false`.
     *
     * @default "F8"
     */
    hotkey?: string | false;

    /** Hold the timers while the pointer is on the stack. @default true */
    pauseOnHover?: boolean;

    /** Hold the timers while the tab or window is in the background. @default true */
    pauseOnHidden?: boolean;

    /** Translate or rename the text it shows and announces. */
    labels?: Partial<ToastLabels>;

    /** Swap the default icon for a type. */
    icons?: Partial<Record<ToastType, ReactNode>>;

    /** Class names for the parts of every toast. */
    classNames?: ToastClassNames;
}

const warnedStores = new WeakMap<ToastStore, number>();

function toLength(value: Offset | undefined, fallback: string): string {
    if (value === undefined) return fallback;

    return typeof value === "number" ? `${value}px` : value;
}

/**
 * Renders the toasts. Mount it once, near the root of the app, and call
 * `toast()` from anywhere.
 *
 * It uses the browser's top layer (the Popover API), so toasts sit above
 * everything with no z-index. A modal `<dialog>` makes the rest of the page
 * inert, so while one is open the toaster moves into it and its toasts stay
 * clickable.
 *
 * Toasts are announced to screen readers when they appear (errors and
 * `important` ones interrupt), pause while hovered, focused, dragged or in a
 * background tab, can be swiped away, closed with Escape, and reached with a
 * hotkey.
 *
 * Unstyled: it places the toasts (the corner, the stack, the swipe and the exit pose) and draws nothing else. Every
 * part has a `data-slot` (`toaster` on the region the toasts live in, `toast-list` for one corner, and per toast
 * `toast`, `toast-card`, `toast-inner`, `toast-content`, `toast-icon`, `toast-body`, `toast-title`, `toast-description`,
 * `toast-count`, `toast-actions`, `toast-action`, `toast-cancel`, `toast-close`, `toast-progress`; the default icons
 * are `toast-type-icon`). A toast's `<li>` carries `data-type`, `data-state="open|closing"`, `data-position`,
 * `data-side`, `data-front`, `data-expanded`, `data-dismissible` and `data-swiping`, and these CSS variables: `--i`
 * (its place in the stack), `--toast-width`, `--gap`, `--peek` (how far a stacked toast shows), `--swipe-x`/`--swipe-y`
 * and `--exit-x`/`--exit-y` (where a closing toast goes; both 0 unless you set them). Other props go on the region, so
 * `className`, `style` and `data-*` there can set variables for every toast. Transitions are yours: the toast is
 * removed when its CSS transitions and animations have finished, at once if it has none.
 *
 * @example
 * // app/layout.tsx
 * <Toaster position="top-right" closeButton />
 *
 * @example
 * // Anywhere else
 * toast.success("Saved");
 */
function Toaster({
    store = defaultToastStore,
    position = "bottom-right",
    visibleToasts = 3,
    overflow = "evict",
    duration = "auto",
    layout = "stack",
    gap = 12,
    offset = 16,
    mobileOffset = 16,
    width = "22rem",
    closeButton = false,
    progress = false,
    swipeDirections,
    hotkey = "F8",
    pauseOnHover = true,
    pauseOnHidden = true,
    labels: labelsProp,
    icons = {},
    classNames,
    className,
    style,
    ...props
}: ToasterProps) {
    const layerRef = useRef<HTMLDivElement>(null);
    const showLayer = useRef(false);

    /* -- the element toasts render into, and the top layer ---------------- */

    const syncLayer = useCallback(() => {
        const layer = layerRef.current;
        if (!layer) return;

        if (typeof layer.showPopover !== "function") {
            // No Popover API: fall back to a very high z-index.
            layer.style.zIndex = "2147483647";
            layer.style.display = showLayer.current ? "block" : "none";
            return;
        }

        try {
            const open = layer.matches(":popover-open");

            if (showLayer.current && !open) layer.showPopover();
            else if (!showLayer.current && open) layer.hidePopover();
        } catch {
            // Not connected yet; the next sync gets it.
        }
    }, []);

    const host = useToasterHost(syncLayer);
    const { politeRef, assertiveRef, announce } = useAnnouncer();

    /* -- store ------------------------------------------------------------ */

    useLayoutEffect(() => {
        store.configure({ duration, limit: visibleToasts, overflow, position });
    }, [store, duration, visibleToasts, overflow, position]);

    useEffect(() => {
        const count = (warnedStores.get(store) ?? 0) + 1;
        warnedStores.set(store, count);

        if (count > 1 && process.env.NODE_ENV !== "production") {
            console.warn(
                "More than one <Toaster> is showing the same toast store, so every toast appears twice. Render one, or give each its own store with createToastStore().",
            );
        }

        return () => {
            warnedStores.set(store, (warnedStores.get(store) ?? 1) - 1);
        };
    }, [store]);

    const snapshot = useSyncExternalStore(
        store.subscribe,
        store.getSnapshot,
        store.getServerSnapshot,
    );

    /** Toasts to draw, newest first, grouped by position. */
    const lists = useMemo(() => {
        const groups = new Map<ToastPosition, ToastRecord[]>();

        for (let index = snapshot.toasts.length - 1; index >= 0; index -= 1) {
            const record = snapshot.toasts[index];
            if (record.queued) continue;

            const place = record.position ?? position;
            const group = groups.get(place);

            if (group) group.push(record);
            else groups.set(place, [record]);
        }

        return groups;
    }, [snapshot.toasts, position]);

    const drawn = useMemo(
        () => [...lists.values()].reduce((sum, list) => sum + list.length, 0),
        [lists],
    );

    useLayoutEffect(() => {
        showLayer.current = drawn > 0;
        syncLayer();
    }, [drawn, host, syncLayer]);

    /* -- hovering, focus and holding the timers --------------------------- */

    const [hovered, setHovered] = useState<ToastPosition | null>(null);
    const [focused, setFocused] = useState<ToastPosition | null>(null);
    const returnFocus = useRef<HTMLElement | null>(null);

    const handlePointerEnter = (place: ToastPosition, event: PointerEvent) => {
        // Touch has no hover: it would hold the timers until the next tap.
        if (event.pointerType !== "mouse") return;

        setHovered(place);
        if (pauseOnHover) store.pause("hover");
    };

    const handlePointerLeave = (event: PointerEvent) => {
        if (event.pointerType !== "mouse") return;

        setHovered(null);
        store.resume("hover");
    };

    const handleFocus = (place: ToastPosition, event: FocusEvent<HTMLElement>) => {
        // A mouse click on a button shouldn't freeze the timers; keyboard focus should.
        if (!isFocusVisible(event.target)) return;

        const from = event.relatedTarget;

        if (!(from instanceof Node && layerRef.current?.contains(from))) {
            returnFocus.current = from instanceof HTMLElement ? from : null;
        }

        setFocused(place);
        store.pause("focus");
    };

    const handleBlur = (event: FocusEvent<HTMLElement>) => {
        const next = event.relatedTarget;

        if (next instanceof Node && event.currentTarget.contains(next)) return;

        setFocused(null);
        store.resume("focus");
    };

    // Nothing left to hover or focus: let go of the timers.
    useEffect(() => {
        if (drawn > 0) return;

        setHovered(null);
        setFocused(null);
        store.resume("hover");
        store.resume("focus");
    }, [drawn, store]);

    useEffect(
        () => () => {
            store.resume("hover");
            store.resume("focus");
            store.resume("hidden");
        },
        [store],
    );

    // A toast that had focus is gone: give focus back to where it came from.
    const toastKey = snapshot.toasts.map((t) => `${t.id}:${t.state}`).join();

    useEffect(() => {
        const target = returnFocus.current;
        if (!target) return;

        const frame = requestAnimationFrame(() => {
            const active = document.activeElement;
            const lost = !active || active === document.body;

            if (lost && target.isConnected) {
                target.focus({ preventScroll: true });
                returnFocus.current = null;
            } else if (!layerRef.current?.contains(active)) {
                returnFocus.current = null;
            }
        });

        return () => cancelAnimationFrame(frame);
    }, [toastKey]);

    // The focused toast was removed. Not every browser fires `blur` for that, and the
    // others' timers would stay held for ever.
    useEffect(() => {
        if (focused === null || layerRef.current?.contains(document.activeElement)) return;

        setFocused(null);
        store.resume("focus");
    }, [focused, toastKey, store]);

    useEffect(() => {
        if (!pauseOnHidden) return;

        const onVisibility = () => {
            if (document.hidden) store.pause("hidden");
            else store.resume("hidden");
        };

        onVisibility();
        document.addEventListener("visibilitychange", onVisibility);

        return () => document.removeEventListener("visibilitychange", onVisibility);
    }, [store, pauseOnHidden]);

    useHotkey(hotkey, () => {
        const newest = layerRef.current?.querySelector<HTMLElement>(
            '[data-toast][data-state="open"]',
        );

        if (!newest) return false;

        newest.focus();
    });

    /* -- context ---------------------------------------------------------- */

    const labels = useMemo(() => ({ ...DEFAULT_LABELS, ...labelsProp }), [labelsProp]);

    const context = useMemo<ToastViewportContextValue>(
        () => ({
            store,
            labels,
            icons,
            classNames,
            closeButton,
            progress,
            announce,
        }),
        [store, labels, icons, classNames, closeButton, progress, announce],
    );

    if (!host) return null;

    const sides =
        typeof offset === "object"
            ? offset
            : { top: offset, right: offset, bottom: offset, left: offset };

    const edge = (value: Offset | undefined, inset: string) =>
        `calc(${toLength(value, "16px")} + env(safe-area-inset-${inset}, 0px))`;

    const layerStyle = {
        "--offset-top": edge(sides.top, "top"),
        "--offset-right": edge(sides.right, "right"),
        "--offset-bottom": edge(sides.bottom, "bottom"),
        "--offset-left": edge(sides.left, "left"),
        "--offset-mobile": toLength(mobileOffset, "16px"),
        "--toast-width": toLength(width, "22rem"),
    } as CSSProperties;

    return createPortal(
        <ToastViewportContext value={context}>
            <div
                ref={politeRef}
                role="status"
                aria-live="polite"
                aria-relevant="additions"
                className="sr-only"
            />
            <div
                ref={assertiveRef}
                role="alert"
                aria-live="assertive"
                aria-relevant="additions"
                className="sr-only"
            />

            <div
                data-slot="toaster"
                {...props}
                ref={layerRef}
                popover="manual"
                role="region"
                aria-label={
                    hotkey
                        ? `${labels.region} (${hotkey})`
                        : labels.region
                }
                tabIndex={-1}
                style={{ ...layerStyle, ...style }}
                // Undoes the browser's popover box, which is a bordered, padded, white one.
                className={cn(
                    "pointer-events-none fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-visible border-0 bg-transparent p-0 outline-none [--peek:0.875rem]",
                    className,
                )}
            >
                {POSITIONS.map((place) => {
                    const toasts = lists.get(place);

                    if (!toasts) return null;

                    return (
                        <ToastList
                            key={place}
                            position={place}
                            toasts={toasts}
                            gap={gap}
                            expanded={
                                layout === "list" ||
                                hovered === place ||
                                focused === place
                            }
                            swipeDirections={
                                swipeDirections ?? SWIPE_DEFAULTS[place]
                            }
                            onPointerEnter={(event) => handlePointerEnter(place, event)}
                            onPointerLeave={handlePointerLeave}
                            onFocus={(event) => handleFocus(place, event)}
                            onBlur={handleBlur}
                        />
                    );
                })}
            </div>
        </ToastViewportContext>,
        host,
    );
}

Toaster.displayName = "Toaster";

/* -------------------------------------------------------------------------- */
/*  One position's list                                                       */
/* -------------------------------------------------------------------------- */

interface ToastListProps {
    position: ToastPosition;
    /** Newest first. */
    toasts: readonly ToastRecord[];
    gap: number;
    expanded: boolean;
    swipeDirections: readonly SwipeDirection[];
    onPointerEnter: (event: PointerEvent) => void;
    onPointerLeave: (event: PointerEvent) => void;
    onFocus: (event: FocusEvent<HTMLElement>) => void;
    onBlur: (event: FocusEvent<HTMLElement>) => void;
}

function ToastList({
    position,
    toasts,
    gap,
    expanded,
    swipeDirections,
    onPointerEnter,
    onPointerLeave,
    onFocus,
    onBlur,
}: ToastListProps) {
    const listRef = useRef<HTMLOListElement>(null);
    const side = position.startsWith("top") ? "top" : "bottom";

    useStackLayout(
        listRef,
        gap,
        toasts.map((t) => `${t.id}:${t.state}`).join(),
    );

    // Closing toasts don't count towards the stack: the others close ranks at once.
    let open = 0;

    return (
        <ol
            data-slot="toast-list"
            ref={listRef}
            data-position={position}
            data-expanded={expanded}
            style={{ "--gap": `${gap}px` } as CSSProperties}
            onPointerEnter={onPointerEnter}
            onPointerLeave={onPointerLeave}
            onFocus={onFocus}
            onBlur={onBlur}
            className={cn(
                "pointer-events-none absolute m-0 w-(--toast-width) max-w-[calc(100vw-2rem)] list-none p-0",
                LIST_POSITION[position],
            )}
        >
            {toasts.map((record) => (
                <ToastItem
                    key={record.id}
                    toast={record}
                    index={record.state === "open" ? open++ : -1}
                    side={side}
                    position={position}
                    expanded={expanded}
                    swipeDirections={swipeDirections}
                />
            ))}
        </ol>
    );
}

/* -------------------------------------------------------------------------- */
/*  One toast                                                                 */
/* -------------------------------------------------------------------------- */

interface ToastItemProps {
    toast: ToastRecord;
    /** 0 is the newest. -1 while closing: it keeps the place it had. */
    index: number;
    side: "top" | "bottom";
    position: ToastPosition;
    expanded: boolean;
    swipeDirections: readonly SwipeDirection[];
}

const ToastItem = memo(function ToastItem({
    toast: record,
    index,
    side,
    position,
    expanded,
    swipeDirections,
}: ToastItemProps) {
    const view = useToastViewport();
    const { store } = view;

    const itemRef = useRef<HTMLLIElement>(null);
    const bodyRef = useRef<HTMLDivElement>(null);
    const closing = record.state === "closing";

    // A closing toast stays where it was while it fades.
    // (State rather than a ref written during render: a render React throws away must not leave its index behind.)
    const [slot, setSlot] = useState(Math.max(index, 0));
    if (index >= 0 && index !== slot) setSlot(index);

    const dismiss = useCallback(
        (reason: ToastCloseReason = "user") => store.dismiss(record.id, reason),
        [store, record.id],
    );

    useSwipeDismiss(itemRef, {
        directions: swipeDirections,
        enabled: record.dismissible && !closing,
        onDismiss: () => dismiss("swipe"),
        onActiveChange: (active) => {
            if (active) store.pause("swipe");
            else store.resume("swipe");
        },
    });

    // Once its exit animation has played, delete it. No animation (reduced
    // motion, no CSS, jsdom): delete it at once.
    useLayoutEffect(() => {
        if (!closing) return;

        const element = itemRef.current;
        let cancelled = false;

        const animations =
            typeof element?.getAnimations === "function"
                ? element.getAnimations({ subtree: false })
                : [];

        Promise.allSettled(animations.map((animation) => animation.finished)).then(
            () => {
                if (!cancelled) store.remove(record.id);
            },
        );

        return () => {
            cancelled = true;
        };
    }, [closing, store, record.id]);

    // Tell screen readers. Once per version of the toast, not per render.
    const announced = useRef(-1);

    useEffect(() => {
        if (closing || announced.current === record.revision) return;

        announced.current = record.revision;

        const text = bodyRef.current?.textContent?.replace(/\s+/g, " ").trim();

        if (text) view.announce(text, record.important || record.type === "error");
    }, [closing, record.revision, record.important, record.type, view]);

    const handleKeyDown = (event: KeyboardEvent<HTMLLIElement>) => {
        if (event.key !== "Escape" || !record.dismissible || event.defaultPrevented) {
            return;
        }

        // Don't let the same key also close a dialog this toast sits in.
        event.preventDefault();
        event.stopPropagation();
        dismiss("escape");
    };

    const classNames = useMemo<ToastClassNames>(() => {
        const own = record.classNames;
        const shared = view.classNames;
        const merged: ToastClassNames = {};

        for (const key of [
            "toast", "card", "content", "icon", "body", "title", "description",
            "actions", "action", "cancel", "close", "count", "progress",
        ] as const) {
            merged[key] = cn(shared?.[key], own?.[key]);
        }

        return merged;
    }, [record.classNames, view.classNames]);

    const update = useCallback(
        (patch: Parameters<ToastStore["update"]>[1]) => void store.update(record.id, patch),
        [store, record.id],
    );

    const context = useMemo<ToastItemContextValue>(
        () => ({ toast: record, dismiss, update, classNames }),
        [record, dismiss, update, classNames],
    );

    const [horizontal, vertical] = [
        swipeDirections.some((d) => d === "left" || d === "right"),
        swipeDirections.some((d) => d === "up" || d === "down"),
    ];
    const showProgress =
        (record.progress ?? view.progress) && Number.isFinite(record.duration);

    return (
        <li
            data-slot="toast"
            ref={itemRef}
            tabIndex={0}
            inert={closing || undefined}
            aria-hidden={closing || undefined}
            data-toast=""
            data-state={record.state}
            data-type={record.type}
            data-position={position}
            data-side={side}
            data-front={slot === 0}
            data-expanded={expanded}
            data-dismissible={record.dismissible}
            style={{ "--i": slot, zIndex: 1000 - slot } as CSSProperties}
            onKeyDown={handleKeyDown}
            className={cn(
                "group/toast pointer-events-auto absolute inset-x-0 select-none",
                horizontal && vertical ? "touch-none" : horizontal ? "touch-pan-y" : "touch-pan-x",

                // Anchored to the edge the stack grows away from.
                "data-[side=top]:top-0 data-[side=top]:origin-top data-[side=bottom]:bottom-0 data-[side=bottom]:origin-bottom",

                // Stacked: a deck, each one a little lower and smaller. Expanded: spread out by measured height.
                "data-[expanded=false]:[translate:0_calc(var(--dir)*var(--i)*var(--peek))] data-[expanded=false]:[scale:calc(1_-_var(--i)*0.05)]",
                "data-[expanded=true]:[translate:0_calc(var(--dir)*var(--y,0px))]",
                "h-[var(--h,auto)] data-[expanded=false]:data-[front=false]:h-[var(--front-h,auto)]",

                // Moves with the finger (--swipe-*), or goes to --exit-* when closing (0 unless you set them).
                "[transform:translate3d(var(--swipe-x,0px),var(--swipe-y,0px),0)]",
                "data-[state=closing]:pointer-events-none data-[state=closing]:[transform:translate3d(var(--exit-x,0px),var(--exit-y,0px),0)]",

                // Keeps the pointer "inside" the list while crossing the gap between toasts.
                "after:absolute after:inset-x-0 after:h-(--gap) after:content-[''] data-[side=top]:after:top-full data-[side=bottom]:after:bottom-full",

                classNames.toast,
            )}
        >
            <div
                data-slot="toast-card"
                style={record.style}
                className={cn("h-full overflow-hidden", record.className, classNames.card)}
            >
                <div
                    data-slot="toast-inner"
                    ref={bodyRef}
                    data-toast-body=""
                    className={cn(
                        "relative",
                        // Cards behind the front one are only an edge: hide what's written on them.
                        "group-data-[expanded=false]/toast:group-data-[front=false]/toast:opacity-0",
                    )}
                >
                    <ToastItemContext value={context}>
                        {record.render ? (
                            record.render({ toast: record, dismiss, update })
                        ) : (
                            <DefaultToastContent />
                        )}

                        {showProgress && <ToastProgress key={record.revision} />}
                    </ToastItemContext>
                </div>
            </div>
        </li>
    );
});

/* -------------------------------------------------------------------------- */
/*  Parts: use them to build your own toast                                   */
/* -------------------------------------------------------------------------- */

/** The standard layout: icon, title, description, buttons, close button. */
function DefaultToastContent() {
    const { toast: record, classNames } = useToastItem();
    const view = useToastViewport();

    const showClose = (record.closeButton ?? view.closeButton) && record.dismissible;
    const hasButtons = Boolean(record.action || record.cancel);

    return (
        <div data-slot="toast-content" className={classNames.content}>
            <ToastIcon />

            <div data-slot="toast-body" className={classNames.body}>
                {record.title != null && record.title !== false && <ToastTitle />}
                {record.description != null && record.description !== false && (
                    <ToastDescription />
                )}
            </div>

            {hasButtons && (
                <div data-slot="toast-actions" className={classNames.actions}>
                    {record.cancel && (
                        <ToastCancel
                            onClick={(event) => record.cancel?.onClick?.(event, record)}
                        >
                            {record.cancel.label}
                        </ToastCancel>
                    )}

                    {record.action && (
                        <ToastAction
                            asChild={Boolean(record.action.href)}
                            onClick={(event) => record.action?.onClick?.(event, record)}
                        >
                            {record.action.href ? (
                                <a href={record.action.href}>{record.action.label}</a>
                            ) : (
                                record.action.label
                            )}
                        </ToastAction>
                    )}
                </div>
            )}

            {showClose && <ToastClose />}
        </div>
    );
}

DefaultToastContent.displayName = "Toast.DefaultContent";

export interface ToastIconProps extends ComponentProps<"span"> {}

/**
 * The type's icon (or the toast's own `icon`), with a hidden label such as
 * "Success:" so the type isn't conveyed by colour alone. Renders nothing for
 * a plain toast with no icon.
 */
function ToastIcon({ className, children, ...props }: ToastIconProps) {
    const { toast: record, classNames } = useToastItem();
    const view = useToastViewport();

    if (record.icon === false) return null;

    const icon =
        children ??
        record.icon ??
        view.icons[record.type] ??
        DEFAULT_ICONS[record.type];

    if (icon == null) return null;

    const label = record.type === "default" ? undefined : view.labels[record.type];

    return (
        <span data-slot="toast-icon" {...props} className={cn(className, classNames.icon)}>
            {icon}
            {label && <span className="sr-only">{label}: </span>}
        </span>
    );
}

ToastIcon.displayName = "Toast.Icon";

export interface ToastTitleProps extends ComponentProps<"div"> {}

/** The toast's title. Shows the toast's own `title` unless given children. */
function ToastTitle({ className, children, ...props }: ToastTitleProps) {
    const { toast: record, classNames } = useToastItem();

    return (
        <div data-slot="toast-title" {...props} className={cn(className, classNames.title)}>
            {children ?? record.title}
            {record.count > 1 && <ToastCount />}
        </div>
    );
}

ToastTitle.displayName = "Toast.Title";

export interface ToastDescriptionProps extends ComponentProps<"div"> {}

/** The toast's description. Shows the toast's own unless given children. */
function ToastDescription({ className, children, ...props }: ToastDescriptionProps) {
    const { toast: record, classNames } = useToastItem();

    return (
        <div data-slot="toast-description" {...props} className={cn(className, classNames.description)}>
            {children ?? record.description}
        </div>
    );
}

ToastDescription.displayName = "Toast.Description";

/** The "×3" badge for a `dedupe` toast that fired three times. */
function ToastCount({ className, ...props }: ComponentProps<"span">) {
    const { toast: record, classNames } = useToastItem();
    const { labels } = useToastViewport();

    if (record.count < 2) return null;

    return (
        <span data-slot="toast-count" {...props} className={cn(className, classNames.count)}>
            <span aria-hidden>×{record.count}</span>
            <span className="sr-only">{labels.repeated(record.count)}</span>
        </span>
    );
}

ToastCount.displayName = "Toast.Count";

export interface ToastActionProps extends ComponentProps<"button"> {
    /** Render your own element (a router `<Link>`, say) instead of a `<button>`. @default false */
    asChild?: boolean;
}

/**
 * A button that closes the toast after it runs. Call `event.preventDefault()`
 * in `onClick` to keep the toast open.
 */
function ToastAction({
    asChild = false,
    className,
    onClick,
    children,
    ...props
}: ToastActionProps) {
    const { dismiss, classNames } = useToastItem();

    const shared = {
        "data-slot": "toast-action",
        ...props,
        onClick: (event: MouseEvent<HTMLButtonElement>) => {
            onClick?.(event);
            if (!event.defaultPrevented) dismiss("action");
        },
        className: cn(className, classNames.action),
    };

    if (asChild) return <Slot {...shared}>{children}</Slot>;

    return (
        <button type="button" {...shared}>
            {children}
        </button>
    );
}

ToastAction.displayName = "Toast.Action";

export interface ToastCancelProps extends ComponentProps<"button"> {
    /** @default false */
    asChild?: boolean;
}

/** A quieter button that closes the toast. */
function ToastCancel({
    asChild = false,
    className,
    onClick,
    children,
    ...props
}: ToastCancelProps) {
    const { dismiss, classNames } = useToastItem();

    const shared = {
        "data-slot": "toast-cancel",
        ...props,
        onClick: (event: MouseEvent<HTMLButtonElement>) => {
            onClick?.(event);
            dismiss("cancel");
        },
        className: cn(className, classNames.cancel),
    };

    if (asChild) return <Slot {...shared}>{children}</Slot>;

    return (
        <button type="button" {...shared}>
            {children}
        </button>
    );
}

ToastCancel.displayName = "Toast.Cancel";

export interface ToastCloseProps extends ComponentProps<"button"> {
    /** @default false */
    asChild?: boolean;
}

/** Closes the toast. Draws an × unless given children. */
function ToastClose({
    asChild = false,
    className,
    children,
    onClick,
    ...props
}: ToastCloseProps) {
    const { dismiss, classNames } = useToastItem();
    const { labels } = useToastViewport();

    const shared = {
        "data-slot": "toast-close",
        "aria-label": labels.close,
        ...props,
        onClick: (event: MouseEvent<HTMLButtonElement>) => {
            onClick?.(event);
            if (!event.defaultPrevented) dismiss("user");
        },
        className: cn(className, classNames.close),
    };

    if (asChild) return <Slot {...shared}>{children}</Slot>;

    return (
        <button type="button" {...shared}>
            {children ?? <X data-slot="toast-close-icon" aria-hidden />}
        </button>
    );
}

ToastClose.displayName = "Toast.Close";

/**
 * A bar that empties as the toast runs out of time. It is animated with the
 * Web Animations API and paused together with the timers, so it never drifts
 * and costs nothing per frame. Rendered automatically when `progress` is on.
 */
function ToastProgress({ className, ...props }: ComponentProps<"div">) {
    const { toast: record, classNames } = useToastItem();
    const { store } = useToastViewport();

    const ref = useRef<HTMLDivElement>(null);
    const animation = useRef<Animation | undefined>(undefined);

    const paused = useSyncExternalStore(
        store.subscribe,
        () => store.getSnapshot().paused,
        () => false,
    );

    useLayoutEffect(() => {
        const element = ref.current;
        if (!element || typeof element.animate !== "function") return;

        const running = element.animate(
            [{ scale: "1 1" }, { scale: "0 1" }],
            { duration: record.duration, easing: "linear", fill: "forwards" },
        );

        if (store.getSnapshot().paused) running.pause();

        animation.current = running;

        return () => running.cancel();
    }, [record.duration, store]);

    useEffect(() => {
        const running = animation.current;
        if (!running) return;

        if (paused) running.pause();
        else if (running.playState === "paused") running.play();
    }, [paused]);

    return (
        <div
            data-slot="toast-progress"
            {...props}
            ref={ref}
            aria-hidden
            // The bar is scaled from its start edge as time runs out; its thickness and colour are yours.
            className={cn(
                "pointer-events-none absolute inset-x-0 bottom-0 origin-left rtl:origin-right",
                className,
                classNames.progress,
            )}
        />
    );
}

ToastProgress.displayName = "Toast.Progress";

/* -------------------------------------------------------------------------- */
/*  Exports                                                                   */
/* -------------------------------------------------------------------------- */

export {
    Toaster,
    DefaultToastContent,
    ToastIcon,
    ToastTitle,
    ToastDescription,
    ToastCount,
    ToastAction,
    ToastCancel,
    ToastClose,
    ToastProgress,
};

/** Drop-in default so `import Toaster from ...` works. Prefer the named export. */
export default Toaster;
