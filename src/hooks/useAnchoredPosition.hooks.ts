// @docs-page
"use client";

import {
    useEffectEvent,
    useLayoutEffect,
    type RefObject,
} from "react";

export type Side = "top" | "bottom" | "left" | "right";
export type Align = "start" | "center" | "end";

export interface UseAnchoredPositionOptions {
    /** Attach observers and position the element. Pass your open state. */
    enabled: boolean;

    /** Side of the anchor to place the element on. Flips if it doesn't fit. @default "bottom" */
    side?: Side;

    /** Alignment along the anchor's edge. @default "start" */
    align?: Align;

    /** Distance between anchor and element, in px. @default 8 */
    sideOffset?: number;

    /** Minimum distance kept from the viewport edges, in px. @default 8 */
    collisionPadding?: number;

    /**
     * For a popup whose anchor sits *inside* another box, such as a submenu
     * opened from an item of its parent menu: that box. The popup is placed
     * against its edge instead of the anchor's, so it never overlaps it (the
     * anchor is inset by the box's border and padding).
     */
    edgeRef?: RefObject<HTMLElement | null>;

    /**
     * Shift the popup along the edge by its own border and padding, so its
     * first row lines up with the anchor instead of its outer box doing so.
     * Meant for menus.
     *
     * @default false
     */
    alignContent?: boolean;

    /** Called when the anchor has scrolled completely out of the viewport. */
    onAnchorHidden?: () => void;
}

const OPPOSITE: Record<Side, Side> = {
    top: "bottom",
    bottom: "top",
    left: "right",
    right: "left",
};

function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Positions `floatingRef` next to `anchorRef` using `position: fixed`
 * coordinates, so the element must be `fixed` or in the top layer (a shown
 * `popover` or `<dialog>`).
 *
 * It flips to the opposite side when the preferred side is too small, shifts
 * along the edge to stay on screen, and exposes the room left as CSS custom
 * properties so your own `max-height` can use them:
 *
 * - `--anchor-width`      width of the anchor
 * - `--available-height`  usable height on the chosen side
 * - `--available-width`   usable width on the chosen side
 *
 * It also sets `data-side` to the side it settled on.
 *
 * Updates are coalesced to one per animation frame and run on resize, scroll
 * (any scroller), and size changes of either element.
 *
 * @example
 * useAnchoredPosition(triggerRef, contentRef, { enabled: open, side: "bottom" });
 */
export function useAnchoredPosition(
    anchorRef: RefObject<HTMLElement | null>,
    floatingRef: RefObject<HTMLElement | null>,
    {
        enabled,
        side = "bottom",
        align = "start",
        sideOffset = 8,
        collisionPadding = 8,
        edgeRef,
        alignContent = false,
        onAnchorHidden,
    }: UseAnchoredPositionOptions,
): void {
    const handleAnchorHidden = useEffectEvent(() => onAnchorHidden?.());

    useLayoutEffect(() => {
        if (!enabled) return;

        const anchor = anchorRef.current;
        const floating = floatingRef.current;
        if (!anchor || !floating) return;

        const update = () => {
            const rect = anchor.getBoundingClientRect();

            // The main axis is measured from `edge`, the cross axis from `rect`.
            const edge = edgeRef?.current?.getBoundingClientRect() ?? rect;
            const viewportWidth = document.documentElement.clientWidth;
            const viewportHeight = document.documentElement.clientHeight;
            const pad = collisionPadding;
            const gap = sideOffset;

            if (
                rect.bottom < 0 ||
                rect.top > viewportHeight ||
                rect.right < 0 ||
                rect.left > viewportWidth
            ) {
                handleAnchorHidden();
                return;
            }

            floating.style.setProperty("--anchor-width", `${rect.width}px`);

            // Measure the natural size, free of the previous constraint.
            floating.style.removeProperty("--available-height");
            floating.style.removeProperty("--available-width");
            // Layout size, not getBoundingClientRect(): that includes the CSS
            // transform, and the enter animation starts at scale(0.95).
            const natural = {
                width: floating.offsetWidth,
                height: floating.offsetHeight,
            };

            const room: Record<Side, number> = {
                bottom: viewportHeight - pad - edge.bottom - gap,
                top: edge.top - gap - pad,
                right: viewportWidth - pad - edge.right - gap,
                left: edge.left - gap - pad,
            };
            const needed = (s: Side) =>
                s === "top" || s === "bottom" ? natural.height : natural.width;

            // Keep the preferred side if it fits. Otherwise flip when the
            // opposite side fits or simply has more room.
            let resolved = side;
            if (room[side] < needed(side)) {
                const opposite = OPPOSITE[side];
                if (room[opposite] >= needed(side) || room[opposite] > room[side]) {
                    resolved = opposite;
                }
            }

            const vertical = resolved === "top" || resolved === "bottom";
            const mainRoom = Math.max(0, Math.floor(room[resolved]));
            const availableHeight = vertical ? mainRoom : Math.max(0, viewportHeight - 2 * pad);
            const availableWidth = vertical ? Math.max(0, viewportWidth - 2 * pad) : mainRoom;

            floating.style.setProperty("--available-height", `${availableHeight}px`);
            floating.style.setProperty("--available-width", `${availableWidth}px`);

            // The variables only ever shrink the element. If it already fits,
            // its size is unchanged, so skip the second measurement: reading
            // layout again right after writing styles forces a synchronous
            // reflow on every scroll and resize tick.
            let width = natural.width;
            let height = natural.height;

            if (natural.height > availableHeight || natural.width > availableWidth) {
                width = floating.offsetWidth;
                height = floating.offsetHeight;
            }

            // Border + padding on each side of the popup, for `alignContent`.
            let insetStart = 0;
            let insetEnd = 0;

            if (alignContent) {
                const style = floating.ownerDocument.defaultView!.getComputedStyle(floating);
                const sides = vertical
                    ? (["Left", "Right"] as const)
                    : (["Top", "Bottom"] as const);
                const inset = (side: string) =>
                    parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) +
                    parseFloat(style.getPropertyValue(`padding-${side.toLowerCase()}`));

                insetStart = inset(sides[0]) || 0;
                insetEnd = inset(sides[1]) || 0;
            }

            let left: number;
            let top: number;

            if (vertical) {
                top = resolved === "bottom" ? edge.bottom + gap : edge.top - gap - height;
                left =
                    align === "start"
                        ? rect.left - insetStart
                        : align === "end"
                          ? rect.right - width + insetEnd
                          : rect.left + (rect.width - width) / 2;
                left = clamp(left, pad, viewportWidth - pad - width);
            } else {
                left = resolved === "right" ? edge.right + gap : edge.left - gap - width;
                top =
                    align === "start"
                        ? rect.top - insetStart
                        : align === "end"
                          ? rect.bottom - height + insetEnd
                          : rect.top + (rect.height - height) / 2;
                top = clamp(top, pad, viewportHeight - pad - height);
            }

            floating.style.left = `${Math.round(left)}px`;
            floating.style.top = `${Math.round(top)}px`;
            floating.dataset.side = resolved;
        };

        let frame = 0;
        const schedule = () => {
            if (frame) return;
            frame = requestAnimationFrame(() => {
                frame = 0;
                update();
            });
        };

        // Scrolling the floating element itself must not trigger a re-layout.
        const onScroll = (event: Event) => {
            if (event.target instanceof Node && floating.contains(event.target)) {
                return;
            }
            schedule();
        };

        update();

        const observer = new ResizeObserver(schedule);
        observer.observe(anchor);
        observer.observe(floating);

        // Scroll doesn't bubble, but it can be captured at the window, which
        // covers every scroll container without walking the DOM for them.
        window.addEventListener("scroll", onScroll, { capture: true, passive: true });
        window.addEventListener("resize", schedule, { passive: true });

        return () => {
            if (frame) cancelAnimationFrame(frame);
            observer.disconnect();
            window.removeEventListener("scroll", onScroll, { capture: true });
            window.removeEventListener("resize", schedule);
        };
    }, [
        enabled,
        anchorRef,
        floatingRef,
        side,
        align,
        sideOffset,
        collisionPadding,
        edgeRef,
        alignContent,
    ]);
}
