// @docs-page

/**
 * Surfaces an error without throwing it: it reaches `window.onerror` (and the
 * console) like any uncaught error, but the code that caught it carries on.
 */
export function reportError(error: unknown): void {
    if (typeof globalThis.reportError === "function") {
        globalThis.reportError(error);
        return;
    }

    setTimeout(() => {
        throw error;
    }, 0);
}

/**
 * Calls a callback the developer passed in. If it throws, the error is
 * reported and the caller's own bookkeeping (releasing a drag, notifying
 * the other listeners) still runs.
 */
export function callSafely<Args extends unknown[]>(
    callback: ((...args: Args) => unknown) | undefined,
    ...args: Args
): void {
    if (!callback) return;

    try {
        callback(...args);
    } catch (error) {
        reportError(error);
    }
}
