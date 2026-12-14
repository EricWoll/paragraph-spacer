// @docs-page

/**
 * `window.matchMedia`, or `null` where there isn't one (jsdom, some embedded
 * web views, the server). Callers treat `null` as "the query doesn't match"
 * and have nothing to subscribe to.
 *
 * @example
 * const reduceMotion = matchMediaSafe("(prefers-reduced-motion: reduce)")?.matches ?? false;
 */
export function matchMediaSafe(query: string): MediaQueryList | null {
    return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(query) : null;
}
