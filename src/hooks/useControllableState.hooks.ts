// @docs-page
"use client";

import { useCallback, useInsertionEffect, useRef, useState } from "react";

export interface UseControllableStateOptions<T> {
    /** Controlled value. `undefined` means "uncontrolled". */
    value?: T;

    /** Initial value when uncontrolled. */
    defaultValue: T;

    /** Called with the next value whenever it changes, controlled or not. */
    onChange?: (next: T) => void;
}

/**
 * The controlled/uncontrolled pattern every form-ish component needs, written
 * once. Pass `value` to control it from outside; omit it and the hook keeps
 * the state itself.
 *
 * The returned setter never changes identity, so it is safe to put in a
 * context value or a dependency list: passing an inline `onChange` does not
 * make every consumer re-render. It always calls the latest `onChange`.
 *
 * @example
 * const [open, setOpen] = useControllableState({
 *     value: props.open,
 *     defaultValue: false,
 *     onChange: props.onOpenChange,
 * });
 */
export function useControllableState<T>({
    value,
    defaultValue,
    onChange,
}: UseControllableStateOptions<T>): [T, (next: T) => void] {
    const [internal, setInternal] = useState(() => defaultValue);

    const isControlled = value !== undefined;
    const current = value !== undefined ? value : internal;

    // What the setter compares against. Synced in an insertion effect, which
    // runs before every layout effect of the same commit, so a child's layout
    // effect that calls the setter already sees this render's value (a layout
    // effect here would run after it). Never written during render.
    const latest = useRef({ current, isControlled, onChange });

    useInsertionEffect(() => {
        latest.current = { current, isControlled, onChange };
    });

    const set = useCallback((next: T) => {
        const state = latest.current;

        if (!state.isControlled) {
            // Uncontrolled: remember it now, so two calls before the next
            // render ("on", "on") report once, and ("on", "off") report both.
            latest.current = { ...state, current: next };
            setInternal(() => next);
        }

        if (!Object.is(next, state.current)) state.onChange?.(next);
    }, []);

    return [current, set];
}
