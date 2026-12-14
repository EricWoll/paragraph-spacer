// @docs-page
"use client";

import { useEffectEvent, useLayoutEffect, type RefObject } from "react";

/**
 * Mirrors an `open` boolean onto an element with the `popover` attribute, so
 * it shows in the browser's top layer: above every z-index and every
 * stacking context, and above anything top-layered *earlier* (e.g. a modal
 * `<dialog>`). Anything shown later stacks above it.
 *
 * Use `popover="manual"` on the element. This hook owns open and close, so the
 * browser's own light dismiss would only fight it.
 *
 * Runs in a layout effect, before paint. `onHidden` fires right after the
 * element has actually been hidden, which is the moment to restore focus.
 *
 * @example
 * <div ref={ref} popover="manual">...</div>
 * usePopoverVisibility(ref, open, () => trigger.focus());
 */
export function usePopoverVisibility(
    ref: RefObject<HTMLElement | null>,
    open: boolean,
    onHidden?: () => void,
): void {
    const handleHidden = useEffectEvent(() => onHidden?.());

    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) return;

        if (open) {
            if (!element.matches(":popover-open")) element.showPopover();
            return;
        }

        if (element.matches(":popover-open")) {
            element.hidePopover();
            handleHidden();
        }
    }, [open, ref]);
}
