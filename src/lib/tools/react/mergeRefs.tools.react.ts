// @docs-page
import { type Ref, type RefCallback } from "react";

/**
 * Combines several refs into one ref callback: `ref={mergeRefs(mine, forwarded)}`.
 * Object refs, callback refs and `null`/`undefined` are all accepted.
 *
 * Callback refs may return a cleanup function (React 19). The merged ref
 * keeps those, and runs them when the element goes away; a ref that returns
 * none is called with `null` then, as React would have. Dropping a cleanup
 * would leak whatever it releases, for example the observer behind
 * `useResizeObserver()`.
 *
 * Memoise the result (`useMemo`) when the refs are stable: a new function
 * each render makes React detach and re-attach the element every time.
 *
 * @example
 * const { ref: sizeRef } = useElementSize();
 * const merged = useMemo(() => mergeRefs(sizeRef, forwardedRef), [sizeRef, forwardedRef]);
 */
export function mergeRefs<T>(...refs: readonly (Ref<T> | null | undefined)[]): RefCallback<T> {
    return (node) => {
        const cleanups: (() => void)[] = [];

        for (const ref of refs) {
            if (ref == null) continue;

            if (typeof ref === "function") {
                const cleanup = ref(node);
                cleanups.push(typeof cleanup === "function" ? cleanup : () => void ref(null));
            } else {
                ref.current = node;
                cleanups.push(() => {
                    ref.current = null;
                });
            }
        }

        return () => {
            for (const cleanup of cleanups) cleanup();
        };
    };
}
