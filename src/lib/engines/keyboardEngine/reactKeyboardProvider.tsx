"use client";

import { createContext, use, useState, type ReactNode } from "react";

import { createKeyboardEngine, getKeyboardEngine, type KeyboardEngine, type KeyboardEngineOptions } from "./keyboardEngine";

const KeyboardEngineContext = createContext<KeyboardEngine | null>(null);

export interface KeyboardEngineProviderProps extends KeyboardEngineOptions {
    /** An engine you made. Without it, the provider makes one from the options, once. */
    engine?: KeyboardEngine;

    children?: ReactNode;
}

/**
 * Gives the shortcuts beneath it an engine of their own, where the shared one on the window is not what you
 * want: another `platform` (to show Mac keys, in a test), a listener on something other than the window, a
 * longer wait for sequences, an app that is one of several on a page.
 *
 * It is optional. Hooks that find no provider use the shared engine, so shortcuts from anywhere in an app
 * reach one keymap. The engine listens only while something is registered, so a provider that unmounts leaves
 * nothing behind.
 *
 * @example
 * <KeyboardEngineProvider sequenceTimeout={1500}>
 *     <App />
 * </KeyboardEngineProvider>
 */
export function KeyboardEngineProvider({ engine: given, children, ...options }: KeyboardEngineProviderProps) {
    const [made] = useState(() => given ?? createKeyboardEngine(options));

    return <KeyboardEngineContext value={given ?? made}>{children}</KeyboardEngineContext>;
}

/**
 * The engine of the nearest `<KeyboardEngineProvider>`, or the shared one of the window. It is how to reach
 * `list`, `run`, `override` and the rest from a component.
 *
 * @example
 * const engine = useKeyboardEngineContext();
 * <button onClick={() => engine.run("palette.open")}>Commands</button>
 */
export function useKeyboardEngineContext(): KeyboardEngine {
    return use(KeyboardEngineContext) ?? getKeyboardEngine();
}

export { useKeyboardEngineContext as useKeyboardEngine };
