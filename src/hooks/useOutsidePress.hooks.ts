// @docs-page
"use client";

import { useEffect, useEffectEvent } from "react";

/**
 * Calls `onOutsidePress` when a pointer press lands outside every element
 * returned by `getRoots`. Use it for light-dismiss of popups.
 *
 * Presses are checked with `event.composedPath()` in the capture phase, so an
 * element that calls `stopPropagation()` can't hide a press from it, and a
 * root that was removed from the DOM by the same press still counts as hit.
 * Anything rendered *inside* a root (including nested popups, since none of
 * these components portal) counts as inside.
 *
 * `getRoots` and `onOutsidePress` are read fresh on every press, so passing
 * inline functions is fine and never re-subscribes the listener.
 *
 * @example
 * useOutsidePress(open, () => [triggerRef.current, contentRef.current], close);
 */
export function useOutsidePress(
    enabled: boolean,
    getRoots: () => ReadonlyArray<Element | null | undefined>,
    onOutsidePress: (event: PointerEvent) => void,
): void {
    const readRoots = useEffectEvent(getRoots);
    const handlePress = useEffectEvent(onOutsidePress);

    useEffect(() => {
        if (!enabled) return;

        const onPointerDown = (event: PointerEvent) => {
            const path = event.composedPath();

            if (readRoots().some((root) => root != null && path.includes(root))) {
                return;
            }

            handlePress(event);
        };

        document.addEventListener("pointerdown", onPointerDown, true);
        return () =>
            document.removeEventListener("pointerdown", onPointerDown, true);
    }, [enabled]);
}
