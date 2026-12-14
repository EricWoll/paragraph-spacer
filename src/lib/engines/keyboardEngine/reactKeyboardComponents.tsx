"use client";

import type { ReactNode } from "react";

import type { ShortcutDefinition, ShortcutHandler } from "./keyboardEngine";
import { useKeyboardScope, useShortcut, type UseKeyboardOptions, type UseKeyboardScopeOptions } from "./reactKeyboardHook";

export interface ShortcutProps extends Omit<UseKeyboardOptions, "sequenceTimeoutMs" | "timeout">, Pick<ShortcutDefinition, "title" | "description" | "group" | "timeout"> {
    /** The keys: `"mod+k"`, `"g i"`, or alternatives in a list. */
    binding: string | readonly string[];

    /** What to do. Return `false` to pass. */
    handler: ShortcutHandler;

    /** What names it, to rebind it or run it. @default the binding */
    id?: string;

    /** Rendered as it is: the shortcut can wrap what it belongs to. */
    children?: ReactNode;
}

/**
 * A shortcut that is there while this is rendered. It is `useShortcut` for the places a hook can't go, and for
 * reading a screen as a list of what is available on it: `{canEdit && <Shortcut … />}` is the whole of "load it
 * only when the user can".
 *
 * @example
 * <Shortcut binding="mod+s" handler={save} title="Save" />
 * {selection.length > 0 && <Shortcut binding="delete" handler={remove} title="Delete selection" />}
 */
export function Shortcut({ binding, handler, children, ...options }: ShortcutProps) {
    useShortcut(binding, handler, options);

    return children ?? null;
}

export interface KeyboardScopeProps extends UseKeyboardScopeOptions {
    /** The scope's name: what `scope` on a shortcut says. */
    name: string;

    children?: ReactNode;
}

/**
 * Turns a scope on while this is rendered: the shortcuts that name it apply, the ones of other scopes
 * are asked after it, and with `exclusive` they are not asked at all. Put it around a modal, a menu or a
 * panel, and its keys live and die with it.
 *
 * @example
 * <KeyboardScope name="modal" exclusive>
 *     <Shortcut binding="escape" scope="modal" handler={close} />
 *     …
 * </KeyboardScope>
 */
export function KeyboardScope({ name, children, ...options }: KeyboardScopeProps) {
    useKeyboardScope(name, options);

    return children ?? null;
}
