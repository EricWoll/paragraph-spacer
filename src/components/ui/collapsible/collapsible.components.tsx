// @docs-page
"use client";

import {
    createContext,
    use,
    useEffect,
    useEffectEvent,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
    type ComponentProps,
    type MouseEvent,
    type Ref,
    type RefObject,
} from "react";
import { flushSync } from "react-dom";

import { matchMediaSafe } from "@/lib/tools/matchMedia.tools";
import { mergeRefs } from "@/lib/tools/react/mergeRefs.tools.react";
import { Slot } from "@/components/ui/slot/slot.components";
import { useControllableState } from "@/hooks/useControllableState.hooks";

/* -------------------------------------------------------------------------- */
/*  Context                                                                   */
/* -------------------------------------------------------------------------- */

export interface CollapsibleContextValue {
    /** Whether the content is showing (or, while it closes, was until a moment ago). */
    open: boolean;

    /**
     * The trigger doesn't toggle. A part of your own should respect it:
     * `setOpen` and `toggle` always work, so code can still open it.
     */
    disabled: boolean;

    /** Open or close it. Fires `onOpenChange` if that is a change. */
    setOpen: (open: boolean) => void;

    /** Open it if it is closed, close it if it is open. */
    toggle: () => void;

    /** `id` of the content, for `aria-controls`. */
    contentId: string;

    /** The trigger. Focus goes back to it when closing would otherwise drop focus from inside the content. */
    triggerRef: RefObject<HTMLElement | null>;
}

const CollapsibleContext = createContext<CollapsibleContextValue | null>(null);

/** Read and control the nearest <Collapsible> from anywhere inside it. */
export function useCollapsible(): CollapsibleContextValue {
    const context = use(CollapsibleContext);

    if (!context) {
        throw new Error("Collapsible parts must be rendered inside <Collapsible>.");
    }

    return context;
}

const stateOf = (open: boolean) => (open ? "open" : "closed");

/* -------------------------------------------------------------------------- */
/*  Collapsible (root)                                                        */
/* -------------------------------------------------------------------------- */

export interface CollapsibleProps extends ComponentProps<"div"> {
    /** Controlled open state. Pair it with `onOpenChange`. */
    open?: boolean;

    /** Initial open state when uncontrolled. @default false */
    defaultOpen?: boolean;

    /** Called when the user (or `setOpen`) asks for a different state. Not called on mount. */
    onOpenChange?: (open: boolean) => void;

    /**
     * The trigger can't be used. Content that is open stays open.
     * @default false
     */
    disabled?: boolean;

    /**
     * Render your own element (a `<section>`, an `<li>`) instead of a <div>.
     * @default false
     */
    asChild?: boolean;
}

/**
 * One section that shows and hides. Put a <CollapsibleTrigger> and a
 * <CollapsibleContent> inside; they can be anywhere in it, wrapped in your own
 * layout. The trigger is a real `<button>` with `aria-expanded` and
 * `aria-controls`, so Enter, Space and screen readers work with nothing added.
 *
 * Closed content is not rendered at all (see `keepMounted` on the content),
 * and opening and closing slide, unless the person asks for reduced motion.
 *
 * Unstyled. Style hooks on every part: `data-slot` (`collapsible`, `collapsible-trigger`, `collapsible-content`),
 * `data-state="open|closed"` and `data-disabled`.
 *
 * @example
 * <Collapsible>
 *     <CollapsibleTrigger>Shipping</CollapsibleTrigger>
 *     <CollapsibleContent>Two to four working days.</CollapsibleContent>
 * </Collapsible>
 *
 * @example
 * // Controlled
 * <Collapsible open={open} onOpenChange={setOpen}>…</Collapsible>
 */
function Collapsible({
    open: openProp,
    defaultOpen = false,
    onOpenChange,
    disabled = false,
    asChild = false,
    children,
    ref,
    ...props
}: CollapsibleProps) {
    const [open, setOpen] = useControllableState({
        value: openProp,
        defaultValue: defaultOpen,
        onChange: onOpenChange,
    });

    const id = useId();
    const triggerRef = useRef<HTMLElement | null>(null);

    const context = useMemo<CollapsibleContextValue>(
        () => ({
            open,
            disabled,
            setOpen,
            toggle: () => setOpen(!open),
            contentId: `${id}-content`,
            triggerRef,
        }),
        [open, disabled, setOpen, id],
    );

    const rootProps = {
        "data-slot": "collapsible",
        ...props,
        "data-state": stateOf(open),
        "data-disabled": disabled ? "" : undefined,
    };

    return (
        <CollapsibleContext value={context}>
            {asChild ? (
                <Slot {...rootProps} ref={ref as Ref<HTMLElement>}>
                    {children}
                </Slot>
            ) : (
                <div {...rootProps} ref={ref}>
                    {children}
                </div>
            )}
        </CollapsibleContext>
    );
}

Collapsible.displayName = "Collapsible";

/* -------------------------------------------------------------------------- */
/*  Trigger                                                                   */
/* -------------------------------------------------------------------------- */

export interface CollapsibleTriggerProps
    extends Omit<ComponentProps<"button">, "type"> {
    /**
     * Render your own element (e.g. your <Button>) instead of a <button>.
     * @default false
     */
    asChild?: boolean;
}

/**
 * The button that opens and closes the content. It is `aria-expanded`, and
 * `aria-controls` points at the content while that is open. Give an icon-only
 * trigger an `aria-label`.
 *
 * Disabled with `<Collapsible disabled>`.
 *
 * @example
 * // Your own button, keeping its look and behaviour
 * <CollapsibleTrigger asChild>
 *     <Button variant="ghost">Details</Button>
 * </CollapsibleTrigger>
 */
function CollapsibleTrigger({
    asChild = false,
    onClick,
    ref,
    children,
    ...props
}: CollapsibleTriggerProps) {
    const { open, disabled, toggle, contentId, triggerRef } = useCollapsible();

    const setRef = useMemo(
        () => mergeRefs<HTMLElement>(triggerRef, ref as Ref<HTMLElement>),
        [triggerRef, ref],
    );

    const triggerProps = {
        "data-slot": "collapsible-trigger",
        ...props,
        "aria-expanded": open,
        "aria-controls": open ? contentId : undefined,
        "data-state": stateOf(open),
        "data-disabled": disabled ? "" : undefined,
        onClick: (event: MouseEvent<HTMLButtonElement>) => {
            onClick?.(event);
            if (event.defaultPrevented || disabled) return;

            toggle();
        },
    };

    if (asChild) {
        // Not a <button>, so there is no `disabled` attribute to rely on.
        return (
            <Slot
                {...triggerProps}
                aria-disabled={disabled || props["aria-disabled"]}
                ref={setRef}
            >
                {children}
            </Slot>
        );
    }

    return (
        <button {...triggerProps} type="button" disabled={disabled} ref={setRef}>
            {children}
        </button>
    );
}

CollapsibleTrigger.displayName = "Collapsible.Trigger";

/* -------------------------------------------------------------------------- */
/*  Content                                                                   */
/* -------------------------------------------------------------------------- */

/** The properties that make up an element's height. Animate all of them to zero and nothing is left behind. */
const BOX = [
    "height",
    "paddingTop",
    "paddingBottom",
    "borderTopWidth",
    "borderBottomWidth",
] as const;

const COLLAPSED: Keyframe = Object.fromEntries(BOX.map((key) => [key, "0px"]));

function boxOf(element: HTMLElement): Keyframe {
    const style = window.getComputedStyle(element);

    return Object.fromEntries(BOX.map((key) => [key, style[key]]));
}

/**
 * Slide the content open or shut with the Web Animations API: no CSS to
 * write, and the height is `auto` again the moment it ends, so content that
 * grows afterwards still fits. It starts from where an interrupted slide had
 * got to, not from the end.
 *
 * Clipping is part of the animation, so it only applies while moving and
 * never cuts off a focus ring afterwards. Closing holds its last frame until
 * the content is taken away, so there is no frame of it at full size.
 */
function slide(
    element: HTMLElement,
    open: boolean,
    duration: number,
    interrupted: Animation | null,
): Animation {
    const current = interrupted ? boxOf(element) : null;
    interrupted?.cancel();

    const natural = boxOf(element);
    const [from, to] = open
        ? [current ?? COLLAPSED, natural]
        : [current ?? natural, COLLAPSED];

    return element.animate(
        [
            { ...from, overflow: "hidden" },
            { ...to, overflow: "hidden" },
        ],
        {
            duration,
            easing: "ease-in-out",
            fill: open ? "none" : "forwards",
        },
    );
}

/** Animations and transitions on the element itself that will end. One that repeats forever never would. */
function finiteAnimations(element: HTMLElement): Animation[] {
    if (typeof element.getAnimations !== "function") return [];

    return element
        .getAnimations({ subtree: false })
        .filter((animation) =>
            Number.isFinite(animation.effect?.getComputedTiming().endTime),
        );
}

export interface CollapsibleContentProps
    extends Omit<ComponentProps<"div">, "id"> {
    /**
     * Keep the content in the DOM, hidden, while closed. What it holds (form
     * input, scroll, a playing video) survives, but it renders and runs
     * effects whether or not anyone opens it. Off, it is not rendered until
     * opened and starts fresh each time, so heavy content costs nothing while
     * closed.
     *
     * @default false
     */
    keepMounted?: boolean;

    /**
     * Keep it hidden in the way that the browser's find-in-page (and a link to
     * an `#anchor` inside it) can still see: it opens itself when something in
     * it is found. Implies `keepMounted`. Browsers without
     * `hidden="until-found"` keep it hidden until it is opened.
     *
     * @default false
     */
    hiddenUntilFound?: boolean;

    /**
     * How long opening and closing take, in milliseconds. `0` for none. It is
     * also none when the person has asked for reduced motion.
     *
     * Closing waits for any CSS animation or transition on the content too, so
     * with `duration={0}` your own `data-[state=closed]:` classes can do the
     * animating.
     *
     * @default 200
     */
    duration?: number;

    /**
     * Render your own element (a `<ul>`, a `<section>`) instead of a <div>.
     * @default false
     */
    asChild?: boolean;
}

/**
 * What opens and closes. Style it with `data-[state=open]:` and
 * `data-[state=closed]:`.
 *
 * Put padding on this element or inside it, not margins: padding is animated
 * with the height, margins are not.
 *
 * It has no role. If it is a landmark people should find, make it one:
 * `<CollapsibleContent role="region" aria-label="Shipping">`.
 *
 * If focus is inside when it closes, focus returns to the trigger instead of
 * being lost.
 *
 * @example
 * <CollapsibleContent className="pt-2">…</CollapsibleContent>
 *
 * @example
 * // Keep a half-written reply while it is folded away
 * <CollapsibleContent keepMounted><textarea /></CollapsibleContent>
 */
function CollapsibleContent({
    keepMounted = false,
    hiddenUntilFound = false,
    duration = 200,
    asChild = false,
    children,
    ref,
    ...props
}: CollapsibleContentProps) {
    const { open, setOpen, contentId, triggerRef } = useCollapsible();

    const elementRef = useRef<HTMLElement | null>(null);
    const setRef = useMemo(
        () => mergeRefs<HTMLElement>(elementRef, ref as Ref<HTMLElement>),
        [ref],
    );

    // `present`: rendered and showing. It follows `open` up at once, and down
    // once the closing slide has played.
    const [present, setPresent] = useState(open);
    if (open && !present) setPresent(true);

    const readDuration = useEffectEvent(() => duration);
    const running = useRef<Animation | null>(null);
    const wasOpen = useRef(open);
    const skipSlide = useRef(false);

    useLayoutEffect(() => {
        // Only a change slides: not the first render, and not a re-render.
        if (wasOpen.current === open) return;
        wasOpen.current = open;

        const element = elementRef.current;
        if (!element) return;

        // Closing takes the focused element away. Send focus somewhere real.
        if (!open && element.contains(element.ownerDocument.activeElement)) {
            triggerRef.current?.focus();
        }

        const reduceMotion =
            matchMediaSafe("(prefers-reduced-motion: reduce)")?.matches ?? false;
        const length = skipSlide.current || reduceMotion ? 0 : readDuration();
        skipSlide.current = false;

        // A slide that is still on screen. One left on an element that has since been taken away is not.
        const previous = running.current;
        running.current = null;

        const interrupted =
            (previous?.effect as KeyframeEffect | null | undefined)?.target === element
                ? previous
                : null;

        if (length > 0 && typeof element.animate === "function") {
            running.current = slide(element, open, length, interrupted);
        } else {
            previous?.cancel();
        }

        if (open) return;

        // Take it away once everything that animates it is done. Nothing does
        // (no motion, no CSS, jsdom): at once, before the next paint.
        const pending = finiteAnimations(element);

        if (pending.length === 0) {
            setPresent(false);
            return;
        }

        let cancelled = false;

        void Promise.allSettled(pending.map((animation) => animation.finished)).then(
            () => {
                if (!cancelled) setPresent(false);
            },
        );

        return () => {
            cancelled = true;
        };
    }, [open, triggerRef]);

    // What a find-in-page match, or a link to an anchor inside, is allowed to do.
    const openRef = useRef(open);

    useLayoutEffect(() => {
        openRef.current = open;
    });

    useEffect(() => {
        const element = elementRef.current;
        if (!hiddenUntilFound || !element) return;

        const reveal = () => {
            // The browser scrolls to the match the moment this returns, so the
            // content has to be open by then, and not still sliding.
            skipSlide.current = true;
            flushSync(() => setOpen(true));

            // A controlled parent may have said no. The browser unhides the
            // element right after this handler, so put it back afterwards.
            setTimeout(() => {
                skipSlide.current = false;

                if (!openRef.current && element.isConnected) {
                    element.setAttribute("hidden", "until-found");
                }
            });
        };

        element.addEventListener("beforematch", reveal);

        return () => element.removeEventListener("beforematch", reveal);
    }, [hiddenUntilFound, setOpen]);

    // React writes `hidden` as a plain attribute and has no "until-found",
    // so that is set by hand, before paint. (Rendered on the server, it is
    // plain `hidden`: nothing to find until the page has loaded.)
    useLayoutEffect(() => {
        if (present) return;

        elementRef.current?.setAttribute(
            "hidden",
            hiddenUntilFound ? "until-found" : "",
        );
    }, [present, hiddenUntilFound]);

    if (!present && !keepMounted && !hiddenUntilFound) return null;

    const contentProps = {
        "data-slot": "collapsible-content",
        ...props,
        id: contentId,
        hidden: present ? undefined : true,
        // While it slides shut it is still there, but nothing in it can be used.
        inert: present && !open ? true : undefined,
        "data-state": stateOf(open),
    };

    return asChild ? (
        <Slot {...contentProps} ref={setRef}>
            {children}
        </Slot>
    ) : (
        <div {...contentProps} ref={setRef}>
            {children}
        </div>
    );
}

CollapsibleContent.displayName = "Collapsible.Content";

/* -------------------------------------------------------------------------- */
/*  Compound export                                                           */
/* -------------------------------------------------------------------------- */

Collapsible.Trigger = CollapsibleTrigger;
Collapsible.Content = CollapsibleContent;

export { Collapsible, CollapsibleTrigger, CollapsibleContent };
