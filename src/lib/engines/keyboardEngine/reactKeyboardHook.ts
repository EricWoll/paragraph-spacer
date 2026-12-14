"use client";

import { useCallback, useEffect, useInsertionEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { eventMods, eventToBinding, modifiersToBinding, type KeyboardPlatform } from "./keyboardBindings";
import {
    definitionBindings,
    getKeyboardEngine,
    liveFields,
    type CommandInfo,
    type ContextRegistration,
    type ContextValue,
    type KeyboardEngine,
    type ListOptions,
    type PendingState,
    type Registration,
    type ShortcutDefinition,
    type ShortcutHandler,
} from "./keyboardEngine";
import { useKeyboardEngineContext } from "./reactKeyboardProvider";

export type { CommandInfo, ContextValue, KeyboardEngine, ListOptions, PendingState, ShortcutDefinition, ShortcutHandler } from "./keyboardEngine";

/* -------------------------------------------------------------------------- */
/*  Registering                                                               */
/* -------------------------------------------------------------------------- */

/** What decides where a shortcut sits in the keymap: when one of these changes it is taken out and put back. */
function structureOf(definitions: readonly ShortcutDefinition[]): string {
    let key = "";

    for (const def of definitions) {
        key += `${def.id}\u0000${definitionBindings(def).join("\u0001")}\u0000${def.scope ?? ""}\u0000${def.on ?? ""}\u0000${def.source ?? ""}\u0002`;
    }

    return key;
}

/**
 * Keeps definitions registered for as long as the component lives (and `enabled`), and current: a new handler,
 * `when` or `title` from a render goes straight into the registration without it moving in the keymap, so
 * closures are never stale and a re-render costs no more than copying a few fields.
 */
function useRegistrations(engine: KeyboardEngine | null, definitions: readonly ShortcutDefinition[], enabled: boolean) {
    const structure = engine && enabled ? structureOf(definitions) : "";
    const latest = useRef(definitions);
    const live = useRef<{ structure: string; registrations: readonly Registration[] }>({ structure: "", registrations: [] });

    // Before any layout effect of the same commit, so that what a child's layout effect triggers already sees them.
    useInsertionEffect(() => {
        latest.current = definitions;

        if (live.current.structure !== structure) return;

        definitions.forEach((def, index) => live.current.registrations[index]?.update(liveFields(def)));
    });

    useEffect(() => {
        if (!engine || !enabled) return;

        const registrations = latest.current.map((def) => engine.register(def));
        live.current = { structure, registrations };

        return () => {
            for (const off of registrations) off();
            live.current = { structure: "", registrations: [] };
        };
    }, [engine, enabled, structure]);
}

/**
 * Registers shortcuts for as long as the component is mounted: the engine's own way in, with the definitions
 * written out. Pass `enabled: false` to unload them.
 *
 * Give it the same array each render, or a new one, as you like: what is registered follows `id`, `binding`,
 * `scope` and `on`, and the rest (handlers, `when`, `title`) is kept current without being re-registered.
 *
 * @example
 * useShortcuts(engine, [
 *     { id: "dialog.toggle", chord: [{ key: "g" }, { key: "d", alt: true }], handler: () => setOpen((open) => !open) },
 * ]);
 */
export function useShortcuts(engine: KeyboardEngine | null | undefined, definitions: readonly ShortcutDefinition[], { enabled = true }: { enabled?: boolean } = {}): void {
    const fallback = useKeyboardEngineContext();
    const resolved = engine === null ? null : engine && typeof engine.register === "function" ? engine : fallback;

    useRegistrations(resolved, definitions, enabled);
}

/** A binding's handler, or the handler with what is special about the binding. */
export type KeyBindingValue = ShortcutHandler | (Omit<ShortcutDefinition, "id" | "binding" | "chord" | "source" | "handler"> & { handler: ShortcutHandler; id?: string });

/** Bindings to what they do: `{ "mod+k": open, "g i": goInbox }`. */
export type KeyBindingMap = Readonly<Record<string, KeyBindingValue>>;

export interface UseKeyboardOptions extends Omit<ShortcutDefinition, "id" | "binding" | "chord" | "handler" | "source" | "enabled"> {
    /**
     * Listen to this element, or document, or any `EventTarget`, in place of the shared engine of the window.
     * `null` listens to nothing (a ref that is not set yet).
     */
    target?: EventTarget | null;

    /** An engine to use, in place of the provider's. */
    engine?: KeyboardEngine;

    /** Unload the shortcuts while `false`: they are not registered, and the keys are free. @default true */
    enabled?: boolean;

    /** How long a sequence waits for its next key, in milliseconds. @default 1000 */
    sequenceTimeoutMs?: number;
}

function useResolvedEngine(target: EventTarget | null | undefined, engine: KeyboardEngine | undefined): KeyboardEngine | null {
    const inherited = useKeyboardEngineContext();

    if (target === null) return null;
    if (target !== undefined) return getKeyboardEngine(target);

    return engine ?? inherited;
}

/**
 * Shortcuts for a component, as a map of binding to handler. It is plug and play: nothing to set up, one
 * listener however many components do this, and the shortcuts are there while the component is.
 *
 * A binding is `mod+k` (Command on a Mac, Control elsewhere), `shift+/`, `escape`, a sequence is chords with
 * spaces (`g i`). A value can be the handler, or the handler with what applies to this binding alone.
 *
 * While typing in a field a shortcut is not fired unless it can't be typing: it has Control or Command (not
 * select, copy, paste, undo), or is Escape or a function key, and `allowInInputs` says otherwise. Holding a key
 * is one press, and `repeat: true` lets it fire again (for moving a cursor). A handler that returns `false` is
 * not taking the key: the browser keeps it, and another shortcut with the same binding may. `scope`, `when` and
 * `within` decide what is live at the moment of the key.
 *
 * @example
 * useKeyboard({
 *     "mod+k": () => setPaletteOpen(true),
 *     "mod+shift+p": { handler: () => setPaletteOpen(true), title: "Commands" },
 *     "g i": () => navigate("/inbox"),
 *     "?": () => setHelpOpen(true),
 * });
 *
 * @example
 * // Only while a panel has focus, and only while there is a selection.
 * useKeyboard({ delete: remove, "mod+d": duplicate }, { within: panelRef, when: "hasSelection" });
 */
export function useKeyboard(bindings: KeyBindingMap, options: UseKeyboardOptions = {}): void {
    const { target, engine: given, enabled = true, sequenceTimeoutMs, ...defaults } = options;
    const engine = useResolvedEngine(target, given);

    const definitions: ShortcutDefinition[] = [];

    for (const binding of Object.keys(bindings)) {
        const value = bindings[binding];
        const own = typeof value === "function" ? { handler: value } : value;

        definitions.push({
            ...defaults,
            timeout: sequenceTimeoutMs ?? defaults.timeout,
            ...own,
            id: own.id ?? binding,
            binding,
        });
    }

    useRegistrations(engine, definitions, enabled);
}

/**
 * One shortcut, for a component that has just one.
 *
 * @example
 * useShortcut("mod+s", save, { title: "Save", preventDefault: true });
 */
export function useShortcut(binding: string | readonly string[], handler: ShortcutHandler, options: UseKeyboardOptions & { id?: string; title?: string } = {}): void {
    const { target, engine: given, enabled = true, sequenceTimeoutMs, id, ...defaults } = options;
    const engine = useResolvedEngine(target, given);

    const definitions: ShortcutDefinition[] = [{ ...defaults, timeout: sequenceTimeoutMs ?? defaults.timeout, id: id ?? (typeof binding === "string" ? binding : binding[0]), binding, handler }];

    useRegistrations(engine, definitions, enabled);
}

/* -------------------------------------------------------------------------- */
/*  Scopes and context                                                        */
/* -------------------------------------------------------------------------- */

export interface UseKeyboardScopeOptions {
    /** Shut out every scope beneath this one (and the global shortcuts, but the ones that say `always`): a modal's. @default false */
    exclusive?: boolean;

    /** Turn the scope on only while `true`. @default true */
    active?: boolean;

    engine?: KeyboardEngine;
}

/**
 * Turns a scope on while the component is mounted (and `active`). Shortcuts registered with `scope: name`
 * apply only then, and the scope that was turned on last is asked first. An `exclusive` scope is how a modal
 * keeps the page's shortcuts from firing behind it.
 *
 * @example
 * function Modal() {
 *     useKeyboardScope("modal", { exclusive: true });
 *     useKeyboard({ escape: close }, { scope: "modal" });
 * }
 */
export function useKeyboardScope(name: string, { exclusive = false, active = true, engine: given }: UseKeyboardScopeOptions = {}): void {
    const inherited = useKeyboardEngineContext();
    const engine = given ?? inherited;

    useEffect(() => (active ? engine.pushScope(name, { exclusive }) : undefined), [engine, name, exclusive, active]);
}

/**
 * Says what is true, for `when` to read, while the component is mounted: `{ hasSelection: selected.length > 0 }`.
 * The values are primitives. When one changes, the engine and what lists its commands (`useKeyboardCommands`)
 * follow. Two components that set the same key: the one that set it last wins, until it goes.
 *
 * @example
 * useKeyboardContext({ hasSelection: selected.length > 0, readOnly });
 * useShortcut("delete", remove, { when: "hasSelection && !readOnly" });
 */
export function useKeyboardContext(values: Readonly<Record<string, ContextValue>>, { engine: given }: { engine?: KeyboardEngine } = {}): void {
    const inherited = useKeyboardEngineContext();
    const engine = given ?? inherited;

    const latest = useRef(values);
    const live = useRef<ContextRegistration | null>(null);
    const keys = Object.keys(values).sort().join("\u0000");

    useInsertionEffect(() => {
        latest.current = values;
        live.current?.update(values);
    });

    useEffect(() => {
        const registration = engine.setContext(latest.current);
        live.current = registration;

        return () => {
            registration();
            live.current = null;
        };
    }, [engine, keys]);
}

/* -------------------------------------------------------------------------- */
/*  Reading the engine                                                        */
/* -------------------------------------------------------------------------- */

/**
 * The sequence that has begun, and what can come next: `null` when none has. It is what a "which key?" hint
 * shows after `g`. It re-renders when a sequence begins, goes on or ends, and not for any other key.
 *
 * @example
 * const pending = useKeyboardPending();
 * return pending && <p>{pending.keys.join(" ")} … {pending.options.map((o) => o.binding).join(", ")}</p>;
 */
export function useKeyboardPending({ engine: given }: { engine?: KeyboardEngine } = {}): PendingState | null {
    const inherited = useKeyboardEngineContext();
    const engine = given ?? inherited;

    return useSyncExternalStore(engine.subscribePending, () => engine.pending, () => null);
}

const noVersion = () => 0;

/** A number that changes when the keymap does, for a memo to depend on. */
function useKeymapVersion(engine: KeyboardEngine): number {
    return useSyncExternalStore(engine.subscribe, engine.getVersion, noVersion);
}

/**
 * The commands of the keymap, with the keys they have now, for a command palette or a list of shortcuts.
 * It follows the keymap: a shortcut that mounts or unmounts, a scope or a context that changes, a key the user
 * rebinds. `available` is what can run now, so a palette can show only those.
 *
 * Availability that is a function (`when: () => …`) is read when the list is made, and the list is made when
 * the keymap changes; for a palette that should follow your state, set it as context (`useKeyboardContext`).
 *
 * @example
 * const commands = useKeyboardCommands({ available: true });
 * return commands.map((c) => <button key={c.id} onClick={() => engine.run(c.id)}>{c.title} {c.display[0]}</button>);
 */
export function useKeyboardCommands(options: ListOptions & { engine?: KeyboardEngine } = {}): CommandInfo[] {
    const inherited = useKeyboardEngineContext();
    const engine = options.engine ?? inherited;
    const version = useKeymapVersion(engine);
    const { available, scope, group, source } = options;

    // eslint-disable-next-line react-hooks/exhaustive-deps
    return useMemo(() => engine.list({ available, scope, group, source }), [engine, version, available, scope, group, source]);
}

/**
 * One command, with the keys it has now: what a menu item shows next to its name. `undefined` while nothing
 * has registered it.
 *
 * @example
 * const save = useCommand("file.save");
 * return <button>Save {save?.display[0]}</button>;
 */
export function useCommand(id: string, { engine: given }: { engine?: KeyboardEngine } = {}): CommandInfo | undefined {
    const inherited = useKeyboardEngineContext();
    const engine = given ?? inherited;
    const version = useKeymapVersion(engine);

    // eslint-disable-next-line react-hooks/exhaustive-deps
    return useMemo(() => engine.get(id), [engine, version, id]);
}

/**
 * Whether a key is down: `"shift"`, `"alt"`, `"mod"`, a letter, or a code (`"KeyK"`). It is what "hold Alt to
 * see the shortcuts" is made of. The engine listens for held keys only while something uses this, and forgets
 * them all when the window loses focus. It re-renders when this key goes down or up, and for no other.
 *
 * @example
 * const showHints = useKeyHeld("alt");
 */
export function useKeyHeld(key: string, { engine: given }: { engine?: KeyboardEngine } = {}): boolean {
    const inherited = useKeyboardEngineContext();
    const engine = given ?? inherited;

    useEffect(() => engine.trackHeld(), [engine]);

    return useSyncExternalStore(engine.subscribeHeld, () => engine.isHeld(key), () => false);
}

/* -------------------------------------------------------------------------- */
/*  Recording a shortcut                                                      */
/* -------------------------------------------------------------------------- */

export interface UseShortcutRecorderOptions {
    /** A shortcut was pressed. `null` when the user cleared it (Backspace or Delete, with nothing else). */
    onRecord?: (binding: string | null) => void;

    /** The user gave up (Escape). */
    onCancel?: () => void;

    /** Take more than one chord: after a chord, wait for another, and take what was pressed when none comes. @default false */
    sequence?: boolean;

    /** How long a sequence waits for another chord, in milliseconds. @default 1000 */
    timeout?: number;

    /** The command being rebound: its own keys are not a conflict with itself. */
    ignoreId?: string;

    /** Write the main modifier as `mod`, so what is recorded works on both kinds of keyboard. @default true */
    portable?: boolean;

    engine?: KeyboardEngine;
}

export interface UseShortcutRecorderResult {
    /** Waiting for keys. */
    recording: boolean;

    /** What has been pressed so far, as a binding; the modifiers held right now (`"mod+shift"`) until a key comes with them. Empty when nothing is. */
    preview: string;

    /** The commands that already have what has been pressed. */
    conflicts: CommandInfo[];

    start: () => void;
    stop: () => void;
}

/**
 * The "press the shortcut you want" field. While it records, every key is taken (so Tab or Escape don't leave
 * the field, the browser's own shortcuts don't run, and the engine's don't fire); it says what has been
 * pressed, who has it already, and tells you when the user is done.
 *
 * @example
 * const recorder = useShortcutRecorder({
 *     ignoreId: command.id,
 *     onRecord: (binding) => engine.override(command.id, binding),
 * });
 * return <button onClick={recorder.start}>{recorder.recording ? recorder.preview || "Press keys…" : "Change"}</button>;
 */
export function useShortcutRecorder(options: UseShortcutRecorderOptions = {}): UseShortcutRecorderResult {
    const inherited = useKeyboardEngineContext();
    const engine = options.engine ?? inherited;

    const [recording, setRecording] = useState(false);
    const [chords, setChords] = useState<readonly string[]>([]);
    const [held, setHeld] = useState("");

    const latest = useRef(options);

    useInsertionEffect(() => {
        latest.current = options;
    });

    const stop = useCallback(() => {
        setRecording(false);
        setChords([]);
        setHeld("");
    }, []);

    const start = useCallback(() => {
        setChords([]);
        setHeld("");
        setRecording(true);
    }, []);

    useEffect(() => {
        if (!recording) return;

        const resume = engine.suspend();
        const platform: KeyboardPlatform = engine.platform;
        const collected: string[] = [];
        let timer: ReturnType<typeof setTimeout> | undefined;

        const finish = (binding: string | null) => {
            clearTimeout(timer);
            stop();
            latest.current.onRecord?.(binding);
        };

        const modifiers = (event: KeyboardEvent) => modifiersToBinding(eventMods(event), platform, latest.current.portable !== false);

        const onKeyDown = (event: KeyboardEvent) => {
            // Every key is the recorder's: nothing may leave the field, or run.
            event.preventDefault();
            event.stopImmediatePropagation();

            if (event.repeat || event.isComposing) return;

            const binding = eventToBinding(event, { platform, layout: engine.layout, portable: latest.current.portable !== false });

            if (binding === null) {
                setHeld(modifiers(event));
                return;
            }

            const alone = eventMods(event) === 0;

            if (alone && event.key === "Escape") {
                clearTimeout(timer);
                stop();
                latest.current.onCancel?.();
                return;
            }

            if (alone && collected.length === 0 && (event.key === "Backspace" || event.key === "Delete")) {
                finish(null);
                return;
            }

            collected.push(binding);
            setChords([...collected]);
            setHeld("");

            if (!latest.current.sequence) {
                finish(collected.join(" "));
                return;
            }

            clearTimeout(timer);
            timer = setTimeout(() => finish(collected.join(" ")), latest.current.timeout ?? 1000);
        };

        const onKeyUp = (event: KeyboardEvent) => {
            event.preventDefault();
            event.stopImmediatePropagation();

            if (collected.length === 0) setHeld(modifiers(event));
        };

        // On the window, in the capture phase: before the page, and before the engine's own listener.
        window.addEventListener("keydown", onKeyDown, true);
        window.addEventListener("keyup", onKeyUp, true);

        return () => {
            window.removeEventListener("keydown", onKeyDown, true);
            window.removeEventListener("keyup", onKeyUp, true);
            clearTimeout(timer);
            resume();
        };
    }, [recording, engine, stop]);

    const binding = chords.join(" ");
    const preview = chords.length > 0 ? binding : held;
    const version = useKeymapVersion(engine);
    const ignoreId = options.ignoreId;

    const conflicts = useMemo(() => {
        if (chords.length === 0) return [];

        try {
            return engine.find(binding).filter((command) => command.id !== ignoreId);
        } catch {
            return [];
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [engine, binding, ignoreId, version]);

    return { recording, preview, conflicts, start, stop };
}
