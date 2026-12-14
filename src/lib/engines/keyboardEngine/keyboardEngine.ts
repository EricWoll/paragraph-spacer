// @docs-page
import { reportError } from "@/lib/tools/reportError.tools";

import {
    ALT,
    CTRL,
    KeyBindingError,
    META,
    chordToBinding,
    codeToKey,
    detectPlatform,
    eventMods,
    formatBinding,
    isModifierKey,
    matchIdsFor,
    normalizeEventKey,
    parseBinding,
    physicalKeyName,
    readStepId,
    selfModifier,
    stepId,
    stepsToBinding,
    type KeyStep,
    type KeyStepSpec,
    type KeyboardPlatform,
} from "./keyboardBindings";
import { compileWhen, type ContextValue, type KeyboardContextReader, type WhenFunction } from "./keyboardWhen";

export type { KeyStepSpec, KeyboardPlatform } from "./keyboardBindings";
export type { ContextValue, KeyboardContextReader } from "./keyboardWhen";

/* -------------------------------------------------------------------------- */
/*  Types                                                                     */
/* -------------------------------------------------------------------------- */

/** How a handler came to be called. */
export type ShortcutTrigger = "keyboard" | "api";

/** What a handler is told about the call. */
export interface ShortcutInvocation {
    /** The shortcut's `id`. */
    id: string;

    /** The binding that was pressed, as it was written. For `run`, the first of the shortcut's bindings. */
    binding: string | undefined;

    trigger: ShortcutTrigger;
    engine: KeyboardEngine;
}

/**
 * What to do when the shortcut is pressed. Return `false` to say "not mine": the next shortcut with the same
 * binding gets its turn, and the browser's own action is not prevented. A promise that rejects is reported.
 *
 * `event` is the real key event. When a command is run from outside the keyboard (`engine.run`, a palette) it is
 * a synthetic one, and `invocation.trigger` is `"api"`.
 */
export type ShortcutHandler = (event: KeyboardEvent, invocation: ShortcutInvocation) => void | false | PromiseLike<unknown>;

/** Where focus has to be for the shortcut to apply: an element, or a way to get it (a ref). */
export type ShortcutWithin = Element | null | (() => Element | null) | { readonly current: Element | null };

/** When the shortcut applies: a condition on the context, as text (`"hasSelection && !readOnly"`) or as a function. */
export type ShortcutWhen = string | ((context: KeyboardContextReader) => boolean);

export interface ShortcutDefinition {
    /**
     * What names the shortcut: to run it, to list it, to rebind it. Shortcuts that are not alike should not share
     * one. Several that do (the same panel opened twice) are all rebound together, and the newest that applies wins.
     */
    id: string;

    /** The keys: `"mod+k"`, `"g i"`, or a list of them for alternatives (`["mod+k", "ctrl+p"]`). None is fine: a command to find, run or bind later. */
    binding?: string | readonly string[];

    /** The keys as steps, for code that builds them: `[{ key: "g" }, { key: "d", alt: true }]` is `"g alt+d"`. */
    chord?: readonly KeyStepSpec[];

    /** What to do. */
    handler: ShortcutHandler;

    /** A name for people, in a palette or a help list. */
    title?: string;

    /** A longer one. */
    description?: string;

    /** A heading for a list of shortcuts to be grouped under. */
    group?: string;

    /**
     * The scope it belongs to. A scope is on only while something has activated it (`pushScope`), and the one
     * activated last is asked first. Without one, the shortcut is global: on whenever nothing blocks it.
     *
     * @default "global"
     */
    scope?: string;

    /** Works through an exclusive scope (a modal) that blocks everything beneath it: a help key, a way out. @default false */
    always?: boolean;

    /** The condition under which it applies. Read when a key is pressed that could trigger it, never before. */
    when?: ShortcutWhen;

    /** Turned off while `false`, but still known: it is listed, as unavailable. @default true */
    enabled?: boolean;

    /** Applies only while focus is inside this element. */
    within?: ShortcutWithin;

    /** The key going down, or coming up. Only a single chord can be `"keyup"`. @default "keydown" */
    on?: "keydown" | "keyup";

    /** Fires again while the key is held. A held key is one press unless this says otherwise. @default false */
    repeat?: boolean;

    /**
     * Applies while typing in a field. `undefined` is "when it can't be typing": chords with Control, Command
     * (but not the ones a field uses itself: select, copy, paste, undo), Escape, function keys, and on a
     * non-Mac, Alt. `true` is always, `false` is never.
     */
    allowInInputs?: boolean;

    /** Stop the browser's own action when the handler ran. @default true */
    preventDefault?: boolean;

    /** Stop the event from reaching anything else. @default false */
    stopPropagation?: boolean;

    /** The higher the sooner, among shortcuts of the same scope with the same binding. @default 0 */
    priority?: number;

    /** How long a sequence waits for its next key, in milliseconds. @default the engine's `sequenceTimeout` */
    timeout?: number;

    /** What loaded it, set by `engine.load(source, …)`. `unload(source)` takes them all out. */
    source?: string;
}

/** What can change while a shortcut stays where it is in the keymap. */
export type ShortcutLive = Partial<Omit<ShortcutDefinition, "id" | "binding" | "chord" | "scope" | "on" | "source">>;

/** A registered shortcut. Call it to take the shortcut out. */
export interface Registration {
    (): void;

    /** The id it was registered under. */
    readonly id: string;

    /** Change what doesn't move it in the keymap (`handler`, `when`, `enabled`, `title`, …). Where it is bound stays. */
    update(live: ShortcutLive): void;
}

/** What an activated context is. Call it to deactivate. */
export interface ContextRegistration {
    (): void;

    /** Change the values this set, keeping its place among the others that set the same keys. */
    update(values: Readonly<Record<string, ContextValue>>): void;
}

/** What a user changed in the keymap: id → its bindings, `[]` for none. Plain data, to keep and to restore. */
export type KeymapOverrides = Readonly<Record<string, readonly string[]>>;

/** What `override` takes: `null` puts the default back, `false` or `[]` leaves the command with no keys. */
export type KeymapOverride = string | readonly string[] | false | null;

export interface CommandInfo {
    id: string;
    title: string | undefined;
    description: string | undefined;
    group: string | undefined;
    source: string | undefined;
    scope: string;

    /** The bindings in force now, as written: the user's, if they changed them. */
    bindings: readonly string[];

    /** The same, as a person reads them (`⌘K`, `Ctrl+K`). */
    display: readonly string[];

    /** What the code gave it. */
    defaultBindings: readonly string[];

    /** The user gave it other keys (or none). */
    overridden: boolean;

    /** It could run now: enabled, its scope active and not blocked, its `when` true. (Focus and typing are decided by the key.) */
    available: boolean;
}

export interface ListOptions {
    /** Only those that can run now (`true`) or only those that can't (`false`). */
    available?: boolean;

    scope?: string;
    group?: string;
    source?: string;
}

export interface PendingOption {
    /** The next key, as a binding (`"i"`, `"mod+c"`). */
    binding: string;

    /** The shortcut it would run. `undefined` when it only goes on to more keys. */
    id: string | undefined;
    title: string | undefined;

    /** There are keys after it. */
    more: boolean;
}

/** A sequence that has begun. */
export interface PendingState {
    /** The chords pressed so far, as bindings. */
    keys: readonly string[];

    /** What can come next, and what each would do. */
    options: readonly PendingOption[];
}

export interface KeyConflict {
    /** The binding, in the engine's one spelling. */
    binding: string;

    /** `"same"`: two commands of one scope have these exact keys (a scope over the global one is shadowing, not a conflict). `"prefix"`: one's keys are the start of another's, so it fires only after a wait. */
    kind: "same" | "prefix";

    ids: readonly string[];
}

export interface KeyboardEngineOptions {
    /**
     * What to listen to. The engine listens only while something is registered, and with one listener however
     * many shortcuts there are. `null` listens to nothing: feed it with `dispatch`.
     *
     * @default window (none on a server)
     */
    target?: EventTarget | null;

    /** Which keyboard's habits `mod` and the printed keys follow. @default this browser's */
    platform?: KeyboardPlatform;

    /** How long a sequence waits for its next key, in milliseconds. @default 1000 */
    sequenceTimeout?: number;

    /** Listen in the capture phase: before the page's own handlers, and so before anything can stop them. @default false */
    capture?: boolean;

    /** Leave alone a key that something has already handled (`event.defaultPrevented`): a menu that took Escape. @default true */
    respectDefaultPrevented?: boolean;

    /** Ask the browser for the layout of this keyboard (where it can say), so that keys that the modifier changed are found by what they are. @default true */
    layout?: boolean;
}

export interface KeyboardEngine {
    readonly platform: KeyboardPlatform;

    /** The default for how long a sequence waits. */
    readonly sequenceTimeout: number;

    /** The browser's map of this keyboard (`event.code` → what it types), once it has been asked for and said. */
    readonly layout: ReadonlyMap<string, string> | null;

    /* ---- shortcuts ---- */

    /** Add a shortcut. Returns what takes it out again. A binding that can't be read throws `KeyBindingError`. */
    register(definition: ShortcutDefinition): Registration;

    /** Add shortcuts that belong together, named `source`. Returns what takes them all out. */
    load(source: string, definitions: readonly ShortcutDefinition[]): () => void;

    /** Take out everything that was loaded under `source`. Returns how many. */
    unload(source: string): number;

    /** Run a command as if its key was pressed (but not asking where focus is). Returns whether one took it. */
    run(id: string, event?: KeyboardEvent): boolean;

    /** The shortcuts, one per id, in the order they were first registered. */
    list(options?: ListOptions): CommandInfo[];

    /** One command, or `undefined`. */
    get(id: string): CommandInfo | undefined;

    /** Which commands have exactly these keys. */
    find(binding: string): CommandInfo[];

    /** Bindings that two commands share, or that one starts the other with. */
    conflicts(): KeyConflict[];

    /* ---- scopes and context ---- */

    /** Turn a scope on. The latest is asked first; with `exclusive`, none below it is asked at all. Returns what turns it off. */
    pushScope(name: string, options?: { exclusive?: boolean }): () => void;

    /** The scopes that are on, the first on first. */
    readonly scopes: readonly string[];

    /** Say what is true, for `when` to read. Several can set a key, and the latest wins until it is deactivated. */
    setContext(values: Readonly<Record<string, ContextValue>>): ContextRegistration;

    getContext(key: string): ContextValue;

    /* ---- the user's keymap ---- */

    /** Give a command other keys (or none), whoever registered it. `null` puts the default back. */
    override(id: string, binding: KeymapOverride): void;

    /** Replace all the user's changes at once, from what `getOverrides` gave. A binding that can't be read is reported and skipped. */
    setOverrides(overrides: Readonly<Record<string, KeymapOverride>>): void;

    /** The user's changes, as data. */
    getOverrides(): KeymapOverrides;

    /* ---- state ---- */

    /** A sequence that has begun and is waiting for its next key. */
    readonly pending: PendingState | null;

    /** Hears when a sequence begins, goes on or ends. Costs nothing while no sequence is pending. */
    subscribePending(listener: () => void): () => void;

    /** A number that changes whenever the keymap, the scopes, the context or the user's changes do. */
    getVersion(): number;

    /** Hears when `getVersion` changes. Called once for a burst of changes, not for each. */
    subscribe(listener: () => void): () => void;

    /** Start keeping track of which keys are down. Returns what stops it. It listens only while someone asks. */
    trackHeld(): () => void;

    /** Whether a key is down (`"shift"`, `"k"`, `"KeyK"`, `"mod"`). Only knows while `trackHeld` is on. */
    isHeld(key: string): boolean;

    /** Hears when a key goes down or up while `trackHeld` is on. */
    subscribeHeld(listener: () => void): () => void;

    /* ---- control ---- */

    /** Stop answering keys (a recorder is listening; an editor has taken over). Returns what resumes. It nests. */
    suspend(): () => void;

    /** Give it a key event of your own: from an iframe, a test. Returns whether it was handled. */
    dispatch(event: KeyboardEvent): boolean;

    /** Stop listening and forget everything. */
    destroy(): void;
}

/* -------------------------------------------------------------------------- */
/*  The keymap: a tree of steps                                               */
/* -------------------------------------------------------------------------- */

type Phase = "down" | "up";

interface TrieNode {
    /** The `stepId` that led here from the parent. */
    id: string;
    parent: TrieNode | null;
    children: Map<string, TrieNode> | null;
    entries: Entry[];

    /** How many entries are here and below. 0 means the node is gone. */
    count: number;
    dead: boolean;

    /** The longest wait that anything below asks for, or -1 until it is worked out. Anything that changes what is below clears it. */
    wait: number;
}

interface Command {
    id: string;
    def: ShortcutDefinition;
    defaults: readonly string[];
    entries: Entry[];
    seq: number;
    when: WhenFunction | null;
    repeating: boolean;
    removed: boolean;
}

interface Entry {
    command: Command;
    steps: readonly KeyStep[];
    written: string;
    node: TrieNode;
    phase: Phase;

    /** What "undefined" means for `allowInInputs`, worked out once. */
    typesSafely: boolean;
}

const newNode = (id: string, parent: TrieNode | null): TrieNode => ({ id, parent, children: null, entries: [], count: 0, dead: false, wait: -1 });

const LIVE_KEYS = [
    "handler", "title", "description", "group", "always", "when", "enabled", "within", "repeat", "allowInInputs", "preventDefault", "stopPropagation", "priority", "timeout",
] as const satisfies readonly (keyof ShortcutDefinition)[];

/** The live fields that a list of commands shows, so that changing them is news. */
const SHOWN = new Set<string>(["title", "description", "group", "enabled", "always"]);

/** What a text field does itself with these (select all, cut, copy, paste, undo, redo). */
const EDITING_KEYS = new Set(["a", "x", "c", "v", "z", "y"]);

/** The part of a definition that `update` takes, every field of it named, so that one left out is cleared rather than kept. */
export function liveFields(def: ShortcutDefinition): ShortcutLive {
    const live: Record<string, unknown> = {};
    for (const key of LIVE_KEYS) live[key] = def[key];
    return live as ShortcutLive;
}

const EMPTY: readonly Entry[] = [];

const syntheticEvent = (): KeyboardEvent =>
    typeof KeyboardEvent === "function" ? new KeyboardEvent("keydown", { cancelable: true }) : (new Event("keydown", { cancelable: true }) as KeyboardEvent);

/** The bindings of a definition as the texts they are written in: `binding`, and `chord` as text. */
export function definitionBindings(def: Pick<ShortcutDefinition, "binding" | "chord">): string[] {
    const written: string[] = [];

    if (typeof def.binding === "string") written.push(def.binding);
    else if (def.binding) written.push(...def.binding);

    if (def.chord) written.push(chordToBinding(def.chord));

    return written;
}

/* -------------------------------------------------------------------------- */
/*  Where the key was pressed                                                 */
/* -------------------------------------------------------------------------- */

const TEXT_INPUTS = new Set(["text", "search", "email", "url", "tel", "password", "number", "date", "datetime-local", "month", "time", "week", ""]);

/**
 * Whether a key pressed on this target is typing: a text field, a textarea, anything `contenteditable`, or what
 * says it is one (`role=textbox`, `searchbox`, `combobox`). A checkbox, a button or a slider is not: a bare key
 * on one of those is free to be a shortcut.
 */
export function isEditableTarget(target: EventTarget | null): boolean {
    if (!target || (target as globalThis.Node).nodeType !== 1) return false;

    const element = target as HTMLElement;
    const tag = element.tagName;

    if (tag === "TEXTAREA" || tag === "SELECT") return true;
    if (tag === "INPUT") return TEXT_INPUTS.has(((element as HTMLInputElement).type ?? "").toLowerCase());
    if (element.isContentEditable === true) return true;

    const role = element.getAttribute("role");
    if (role === "textbox" || role === "searchbox" || role === "combobox") return true;

    // jsdom has no `isContentEditable`.
    const attribute = element.closest?.("[contenteditable]")?.getAttribute("contenteditable");
    return attribute !== null && attribute !== undefined && attribute !== "false";
}

interface EventState {
    event: KeyboardEvent;
    path: readonly EventTarget[] | null;
    editable: boolean | null;
    keyboard: boolean;
}

const stateFor = (event: KeyboardEvent, keyboard: boolean): EventState => ({ event, path: null, editable: null, keyboard });

function pathOf(state: EventState): readonly EventTarget[] {
    if (state.path === null) {
        const composed = typeof state.event.composedPath === "function" ? state.event.composedPath() : [];
        state.path = composed.length > 0 ? composed : state.event.target ? [state.event.target] : [];
    }

    return state.path;
}

function editableIn(state: EventState): boolean {
    if (state.editable === null) {
        const target = state.event.target as (Element & { shadowRoot?: ShadowRoot | null }) | null;

        // Focus on an ordinary element: it is where the key went, and there is no path to build. Only an element that
        // holds a shadow tree can be hiding the real target.
        state.editable = target && target.nodeType === 1 && !target.shadowRoot ? isEditableTarget(target) : isEditableTarget(pathOf(state)[0] ?? null);
    }

    return state.editable;
}

/* -------------------------------------------------------------------------- */
/*  The engine                                                                */
/* -------------------------------------------------------------------------- */

/**
 * A keyboard engine: one listener, a tree of everything that is bound, and rules for which binding is live.
 *
 * What it costs is what the key costs, never what the keymap does. A key press is looked up in a tree of steps
 * (a few map lookups, however many shortcuts there are), a key that nothing starts with is turned away before
 * anything is allocated, and the engine listens at all only while something is registered.
 *
 * What is live is decided when the key is pressed, from what is true then: the scopes that are on (the
 * latest first, a modal's exclusive scope shutting out what lies beneath), the context that `when` reads, whether
 * focus is inside the `within` element, whether the key would be typing. Shortcuts come and go with the
 * components that register them, and are loaded and unloaded in groups.
 *
 * @example
 * const engine = createKeyboardEngine();
 *
 * const off = engine.register({
 *     id: "palette.open",
 *     title: "Open the command palette",
 *     binding: ["mod+k", "mod+shift+p"],
 *     handler: () => openPalette(),
 * });
 *
 * engine.register({ id: "go.inbox", binding: "g i", when: "signedIn", handler: () => goTo("/inbox") });
 */
export function createKeyboardEngine(options: KeyboardEngineOptions = {}): KeyboardEngine {
    const platform = options.platform ?? detectPlatform();
    const sequenceTimeout = options.sequenceTimeout ?? 1000;
    const respectDefaultPrevented = options.respectDefaultPrevented ?? true;
    const capture = options.capture ?? false;

    const target: EventTarget | null = options.target === undefined ? (typeof window === "undefined" ? null : window) : options.target;

    const roots: Record<Phase, TrieNode> = { down: newNode("", null), up: newNode("", null) };

    /** The first key of every binding, counted: a key that isn't here can't start anything. */
    const rootKeys: Record<Phase, Map<string, number>> = { down: new Map(), up: new Map() };
    const counts = { down: 0, up: 0, physical: 0, repeat: 0, modifier: 0 };

    const commands = new Map<string, Command[]>();
    const sources = new Map<string, Set<Registration>>();
    const overrides = new Map<string, readonly string[]>();

    let seq = 0;
    let layout: ReadonlyMap<string, string> | null = null;
    let destroyed = false;
    let suspended = 0;

    /* ---- scopes and context ---- */

    interface ScopeLayer {
        name: string;
        exclusive: boolean;
    }

    let scopeStack: ScopeLayer[] = [];

    /** The rank of the highest exclusive scope. What is ranked beneath it is shut out. */
    let floor = 0;

    const contextLayers = new Map<string, { value: ContextValue }[]>();

    const getContext = (key: string): ContextValue => {
        const layers = contextLayers.get(key);
        return layers && layers.length > 0 ? layers[layers.length - 1].value : undefined;
    };

    const reader: KeyboardContextReader = { get: getContext };

    function rankOf(def: ShortcutDefinition): number {
        const name = def.scope;
        if (name === undefined || name === "global") return 0;

        for (let index = scopeStack.length - 1; index >= 0; index--) if (scopeStack[index].name === name) return index + 1;

        return -1;
    }

    function scopeAllows(def: ShortcutDefinition): boolean {
        const rank = rankOf(def);
        return rank >= 0 && (rank >= floor || def.always === true);
    }

    /* ---- notifying ---- */

    let version = 0;
    let scheduled = false;
    const changeListeners = new Set<() => void>();

    function flushChanges() {
        scheduled = false;

        for (const listener of [...changeListeners]) {
            try {
                listener();
            } catch (error) {
                reportError(error);
            }
        }
    }

    function changed() {
        version++;

        if (!scheduled && changeListeners.size > 0) {
            scheduled = true;
            queueMicrotask(flushChanges);
        }
    }

    /* ---- the tree ---- */

    function insert(entry: Entry) {
        const { steps, phase } = entry;
        let node = roots[phase];

        for (const step of steps) {
            const id = stepId(step.mods, step.key);
            let child = node.children?.get(id);

            if (!child) {
                child = newNode(id, node);
                (node.children ??= new Map()).set(id, child);
            }

            child.count++;
            node.wait = -1;
            node = child;
        }

        node.entries.push(entry);
        node.wait = -1;
        entry.node = node;

        const first = steps[0].key;
        const keys = rootKeys[phase];
        keys.set(first, (keys.get(first) ?? 0) + 1);

        counts[phase]++;
        if (first.startsWith("[")) counts.physical++;
        if (isModifierKey(first)) counts.modifier++;
    }

    function remove(entry: Entry) {
        const { node, phase, steps } = entry;
        node.entries.splice(node.entries.indexOf(entry), 1);

        for (let at: TrieNode | null = node; at; at = at.parent) {
            at.wait = -1;
            if (!at.parent) break;

            at.count--;

            if (at.count === 0) {
                at.dead = true;
                at.parent.children?.delete(at.id);
                if (at.parent.children?.size === 0) at.parent.children = null;
            }
        }

        const first = steps[0].key;
        const keys = rootKeys[phase];
        const left = (keys.get(first) ?? 1) - 1;

        if (left <= 0) keys.delete(first);
        else keys.set(first, left);

        counts[phase]--;
        if (first.startsWith("[")) counts.physical--;
        if (isModifierKey(first)) counts.modifier--;
    }

    /** Whether the first step of a binding is one that a text field does not use for its own typing. */
    function safeInFields(steps: readonly KeyStep[]): boolean {
        const { key, mods } = steps[0];

        // Select all, cut, copy, paste, undo and redo belong to the field, with Shift or without.
        if (mods & (CTRL | META)) return !(EDITING_KEYS.has(key) && (mods & ALT) === 0);

        // On a Mac, Option types characters.
        if (mods & ALT) return platform !== "mac";

        return key === "escape" || /^f\d+$/.test(key);
    }

    /** Put a command's entries in the tree, from the bindings it has now. */
    function bind(command: Command) {
        const fromUser = overrides.has(command.id);
        const written = fromUser ? (overrides.get(command.id) as readonly string[]) : command.defaults;
        const phase: Phase = command.def.on === "keyup" ? "up" : "down";
        const entries: Entry[] = [];

        for (const text of written) {
            let steps: readonly KeyStep[];

            try {
                steps = parseBinding(text, platform);
                if (phase === "up" && steps.length > 1) throw new KeyBindingError(text, 'a sequence can\'t be bound to "keyup": only a single chord can.');
            } catch (error) {
                // A binding the user typed is theirs to get wrong, and the page's own is for us to say.
                if (fromUser) {
                    reportError(error);
                    continue;
                }

                throw error;
            }

            entries.push({ command, steps, written: text, node: roots[phase], phase, typesSafely: safeInFields(steps) });
        }

        for (const entry of entries) insert(entry);

        command.entries = entries;
        if (command.repeating) counts.repeat += entries.length;
    }

    function unbind(command: Command) {
        for (const entry of command.entries) remove(entry);

        if (command.repeating) counts.repeat -= command.entries.length;
        command.entries = [];
    }

    function rebind(command: Command) {
        unbind(command);
        bind(command);
        dropDeadPending();
    }

    /* ---- pending sequence ---- */

    interface Pending {
        nodes: TrieNode[];

        /** The `stepId` of each chord so far. */
        ids: string[];
        deferred: { entries: readonly Entry[]; event: KeyboardEvent } | null;
        state: PendingState;
    }

    let pending: Pending | null = null;

    /**
     * One timer for all the waiting there is: it is set when a sequence begins and, when it goes off, looks at the
     * clock. Each key of a sequence only moves the deadline, and the key that ends one leaves the timer to
     * find nothing to do. Making and cancelling a timer for each key would cost more than the key does.
     */
    let timer: ReturnType<typeof setTimeout> | undefined;
    let deadline = 0;

    const now = () => (typeof performance === "undefined" ? Date.now() : performance.now());

    function onTimer() {
        timer = undefined;
        if (!pending) return;

        const left = deadline - now();

        if (left > 1) {
            arm(left);
            return;
        }

        flushDeferred();
        clearPending();
    }

    function arm(wait: number) {
        timer = setTimeout(onTimer, wait);
        // A page that is closing (or a script that is done) should not be held open to see a sequence out.
        (timer as { unref?: () => void }).unref?.();
    }
    const pendingListeners = new Set<() => void>();

    function notifyPending() {
        for (const listener of [...pendingListeners]) {
            try {
                listener();
            } catch (error) {
                reportError(error);
            }
        }
    }

    function clearPending() {
        if (!pending) return;

        pending = null;
        notifyPending();
    }

    function flushDeferred() {
        const deferred = pending?.deferred;
        if (!deferred) return;

        pending!.deferred = null;
        fire(deferred.entries, deferred.event, "keyboard");
    }

    function dropDeadPending() {
        if (pending && pending.nodes.some((node) => node.dead)) clearPending();
    }

    /* ---- what is live ---- */

    function evaluateWhen(command: Command): boolean {
        if (!command.when) return true;

        try {
            return command.when(reader);
        } catch (error) {
            reportError(error);
            return false;
        }
    }

    function insideWithin(within: ShortcutWithin, state: EventState): boolean {
        const element = typeof within === "function" ? within() : within && "current" in within ? within.current : within;
        if (!element) return false;

        const path = pathOf(state);
        return path.length > 0 ? path.includes(element) : false;
    }

    function allowedInFields(entry: Entry, state: EventState): boolean {
        const setting = entry.command.def.allowInInputs;

        // A chord that a field has no use for is never typing, and nothing needs to be looked at to know it.
        if (setting === true || (setting === undefined && entry.typesSafely)) return true;

        return !editableIn(state);
    }

    /** Whether the entry would apply to this key press, apart from the key being held down. */
    function applies(entry: Entry, state: EventState): boolean {
        const { command } = entry;
        const def = command.def;

        if (def.enabled === false || !scopeAllows(def) || !evaluateWhen(command)) return false;
        if (!state.keyboard) return true;

        return (def.within === undefined || insideWithin(def.within, state)) && allowedInFields(entry, state);
    }

    const runnable = (entry: Entry, state: EventState) => (!state.event.repeat || entry.command.def.repeat === true) && applies(entry, state);

    /** Whether anything below this node could still be pressed. */
    function hasLive(node: TrieNode, state: EventState): boolean {
        if (!node.children) return false;

        for (const child of node.children.values()) {
            for (const entry of child.entries) if (applies(entry, state)) return true;
            if (hasLive(child, state)) return true;
        }

        return false;
    }

    const before = (a: Entry, b: Entry): number =>
        rankOf(b.command.def) - rankOf(a.command.def) || (b.command.def.priority ?? 0) - (a.command.def.priority ?? 0) || b.command.seq - a.command.seq;

    /* ---- invoking ---- */

    function invoke(command: Command, written: string | undefined, event: KeyboardEvent, trigger: ShortcutTrigger): boolean {
        const def = command.def;
        let result: unknown;

        try {
            result = def.handler(event, { id: command.id, binding: written, trigger, engine });
        } catch (error) {
            reportError(error);
        }

        if (result === false) return false;

        if (result && typeof (result as PromiseLike<unknown>).then === "function") (result as PromiseLike<unknown>).then(undefined, reportError);

        if (def.preventDefault !== false) event.preventDefault();
        if (def.stopPropagation) event.stopPropagation();

        return true;
    }

    /** Ask each in turn, until one takes it. */
    function fire(entries: readonly Entry[], event: KeyboardEvent, trigger: ShortcutTrigger): boolean {
        for (const entry of entries) if (invoke(entry.command, entry.written, event, trigger)) return true;
        return false;
    }

    /* ---- dispatching a key ---- */

    interface Advance {
        nodes: TrieNode[];
        runs: Entry[];
        live: boolean;
    }

    function advance(from: readonly TrieNode[], ids: readonly string[], state: EventState): Advance | null {
        let nodes: TrieNode[] | null = null;

        for (const node of from) {
            const children = node.dead ? null : node.children;
            if (!children) continue;

            for (const id of ids) {
                const child = children.get(id);
                if (!child || child.dead) continue;

                if (!nodes) nodes = [child];
                else if (!nodes.includes(child)) nodes.push(child);
            }
        }

        if (!nodes) return null;

        let runs: Entry[] | null = null;
        let live = false;

        for (const node of nodes) {
            for (const entry of node.entries) if (runnable(entry, state)) (runs ??= []).push(entry);
            if (!live && hasLive(node, state)) live = true;
        }

        if (!runs && !live) return null;
        if (runs && runs.length > 1) runs.sort(before);

        return { nodes, runs: runs ?? (EMPTY as Entry[]), live };
    }

    function optionsAfter(nodes: readonly TrieNode[], state: EventState): PendingOption[] {
        const found = new Map<string, PendingOption>();

        for (const node of nodes) {
            if (!node.children) continue;

            for (const [id, child] of node.children) {
                let best: Entry | undefined;

                for (const entry of child.entries) if (applies(entry, state) && (!best || before(entry, best) < 0)) best = entry;

                const more = hasLive(child, state);
                if (!best && !more) continue;

                const binding = stepsToBinding([readStepId(id)]);
                found.set(binding, { binding, id: best?.command.id, title: best?.command.def.title, more });
            }
        }

        return [...found.values()].sort((a, b) => (a.binding < b.binding ? -1 : a.binding > b.binding ? 1 : 0));
    }

    /** The longest that anything below this node asks to wait. Worked out once, until what is below changes. */
    function waitBelow(node: TrieNode): number {
        if (node.wait >= 0) return node.wait;

        let longest = 0;

        for (const child of node.children?.values() ?? []) {
            for (const entry of child.entries) longest = Math.max(longest, entry.command.def.timeout ?? sequenceTimeout);
            longest = Math.max(longest, waitBelow(child));
        }

        return (node.wait = longest);
    }

    /** How long to wait for the next key: the longest that anything below asks for. */
    function waitFor(nodes: readonly TrieNode[]): number {
        let longest = 0;
        for (const node of nodes) longest = Math.max(longest, waitBelow(node));
        return longest || sequenceTimeout;
    }

    /** What a sequence has pressed and what can come next, worked out when somebody asks: most sequences have nobody asking. */
    class PendingView implements PendingState {
        private chords: readonly string[] | null = null;
        private next: readonly PendingOption[] | null = null;

        constructor(
            private readonly ids: readonly string[],
            private readonly nodes: readonly TrieNode[],
            private readonly state: EventState,
        ) {}

        get keys(): readonly string[] {
            return (this.chords ??= this.ids.map((id) => stepsToBinding([readStepId(id)])));
        }

        get options(): readonly PendingOption[] {
            return (this.next ??= optionsAfter(this.nodes, this.state));
        }
    }

    function beginPending(nodes: TrieNode[], deferred: Pending["deferred"], state: EventState) {
        const ids = [...(pending?.ids ?? []), nodes[0].id];
        const wait = waitFor(nodes);

        pending = { nodes, ids, deferred, state: new PendingView(ids, nodes, state) };

        deadline = now() + wait;
        if (timer === undefined) arm(wait);

        notifyPending();
    }

    function matchIds(event: KeyboardEvent, key: string, mods: number): string[] {
        return matchIdsFor(event, key, mods, layout, counts.physical > 0);
    }

    function dispatch(event: KeyboardEvent): boolean {
        if (suspended > 0 || destroyed) return false;

        // A key pressed to compose text (an input method, a dead key) is not a shortcut.
        if (event.isComposing || event.keyCode === 229) return false;
        if (respectDefaultPrevented && event.defaultPrevented) return false;

        const phase: Phase = event.type === "keyup" ? "up" : "down";
        if (counts[phase] === 0) return false;

        const key = normalizeEventKey(event.key);
        if (key === "unidentified" && !event.code) return false;

        // AltGr is Control and Alt held down together by the system: it is typing a character.
        if (event.ctrlKey && event.altKey && event.getModifierState?.("AltGraph")) return false;

        const modifier = isModifierKey(key);

        if (modifier && (counts.modifier === 0 || (phase === "down" && pending))) return false;

        if (phase === "down" && event.repeat) {
            // Holding a key down is one press, for the one that began a sequence and for those that don't repeat.
            if (pending || counts.repeat === 0) return false;
        }

        const mods = modifier ? eventMods(event) & ~selfModifier(key) : eventMods(event);

        if (!pending) {
            const keys = rootKeys[phase];

            // Nothing starts with this key: not as it is, not as the key it is on a Latin layout, and not as the physical key.
            if (!keys.has(key) && !(counts.physical > 0 && event.code && keys.has(physicalKeyName(event.code)))) {
                const fallback = mods !== 0 || key === "dead" || key === "unidentified" ? codeToKey(event.code, layout) : null;
                if (fallback === null || !keys.has(fallback)) return false;
            }
        }

        const ids = matchIds(event, key, mods);
        const state = stateFor(event, true);

        if (phase === "up") {
            const found = advance([roots.up], ids, state);
            return found !== null && fire(found.runs, event, "keyboard");
        }

        if (pending) {
            const found = advance(pending.nodes, ids, state);

            if (found) return commit(found, event, state);

            // The sequence went wrong. What it would have done on its own happens now, and this key starts afresh.
            flushDeferred();
            clearPending();
        }

        const found = advance([roots.down], ids, state);
        return found !== null && commit(found, event, state);
    }

    function commit(found: Advance, event: KeyboardEvent, state: EventState): boolean {
        if (found.live) {
            // This key opens a sequence: it is spent, and what it would do alone waits for what follows, or for the wait to end.
            beginPending(found.nodes, found.runs.length > 0 ? { entries: found.runs, event } : null, state);
            event.preventDefault();
            return true;
        }

        clearPending();
        return fire(found.runs, event, "keyboard");
    }

    /* ---- listening ---- */

    const onKeyDown = (event: Event) => void dispatch(event as KeyboardEvent);
    const onBlur = () => {
        clearPending();
        clearHeld();
    };

    const attached = { down: false, up: false, held: false, blur: false };

    /** Listens to what has to be listened to, and no more. */
    function listen() {
        if (!target || destroyed) return;

        const toggle = (name: keyof typeof attached, wanted: boolean, type: string, handler: EventListener, on: EventTarget, useCapture: boolean) => {
            if (wanted === attached[name]) return;

            attached[name] = wanted;

            if (wanted) on.addEventListener(type, handler, useCapture);
            else on.removeEventListener(type, handler, useCapture);
        };

        const wantsDown = counts.down > 0;
        const wantsUp = counts.up > 0;
        const wantsHeld = heldRefs > 0;
        const win = blurTarget();

        toggle("down", wantsDown, "keydown", onKeyDown, target, capture);
        toggle("up", wantsUp, "keyup", onKeyDown, target, capture);
        toggle("held", wantsHeld, "keydown", onHeldDown, target, true);
        toggle("blur", wantsDown || wantsUp || wantsHeld, "blur", onBlur, win ?? target, true);

        // The held keys also need to hear the key come up.
        if (wantsHeld !== heldUpAttached) {
            heldUpAttached = wantsHeld;

            if (wantsHeld) target.addEventListener("keyup", onHeldUp, true);
            else target.removeEventListener("keyup", onHeldUp, true);
        }

        if (wantsDown || wantsUp || wantsHeld) loadLayout();
    }

    function blurTarget(): EventTarget | null {
        const anything = target as { defaultView?: Window | null; ownerDocument?: Document | null; addEventListener?: unknown } | null;
        if (!anything) return null;
        if (typeof (anything as Window).addEventListener === "function" && (anything as Window).window === anything) return anything as unknown as EventTarget;
        return anything.defaultView ?? anything.ownerDocument?.defaultView ?? null;
    }

    let layoutAsked = false;

    function loadLayout() {
        if (layoutAsked || options.layout === false) return;
        layoutAsked = true;

        const keyboard = (globalThis.navigator as { keyboard?: { getLayoutMap?: () => Promise<ReadonlyMap<string, string>>; addEventListener?: (type: string, listener: () => void) => void } } | undefined)?.keyboard;
        if (!keyboard?.getLayoutMap) return;

        const ask = () => {
            try {
                keyboard.getLayoutMap!().then(
                    (map) => void (layout = map),
                    // Where the page may not ask (a frame without permission), the keys are read by what they say.
                    () => {},
                );
            } catch {
                // The same.
            }
        };

        ask();
        keyboard.addEventListener?.("layoutchange", ask);
    }

    /* ---- held keys ---- */

    let heldRefs = 0;
    let heldUpAttached = false;
    const held = new Map<string, string>();
    const heldListeners = new Set<() => void>();

    const notifyHeld = () => {
        for (const listener of [...heldListeners]) {
            try {
                listener();
            } catch (error) {
                reportError(error);
            }
        }
    };

    function clearHeld() {
        if (held.size === 0) return;

        held.clear();
        notifyHeld();
    }

    function onHeldDown(raw: Event) {
        const event = raw as KeyboardEvent;
        const id = event.code || event.key;

        if (held.has(id)) return;

        held.set(id, normalizeEventKey(event.key));
        notifyHeld();
    }

    function onHeldUp(raw: Event) {
        const event = raw as KeyboardEvent;
        const id = event.code || event.key;
        let did = held.delete(id);

        // On a Mac, no key comes up while Command is down, so releasing it ends them all.
        if (event.key === "Meta") {
            for (const [code, key] of held) {
                if (!isModifierKey(key)) {
                    held.delete(code);
                    did = true;
                }
            }
        }

        if (did) notifyHeld();
    }

    /* ---- commands ---- */

    function infoOf(commandsOfId: readonly Command[]): CommandInfo {
        // The newest one that applies, or else the newest.
        let best = commandsOfId[commandsOfId.length - 1];

        for (let index = commandsOfId.length - 1; index >= 0; index--) {
            const command = commandsOfId[index];

            if (command.def.enabled !== false && scopeAllows(command.def) && evaluateWhen(command)) {
                best = command;
                break;
            }
        }

        const def = best.def;
        const bindings = best.entries.map((entry) => entry.written);
        const available = def.enabled !== false && scopeAllows(def) && evaluateWhen(best);

        return {
            id: best.id,
            title: def.title,
            description: def.description,
            group: def.group,
            source: def.source,
            scope: def.scope ?? "global",
            bindings,
            display: bindings.map((text) => formatBinding(text, { platform })),
            defaultBindings: best.defaults,
            overridden: overrides.has(best.id),
            available,
        };
    }

    /* ---- the API ---- */

    function register(definition: ShortcutDefinition): Registration {
        if (destroyed) throw new Error("This keyboard engine has been destroyed.");
        if (typeof definition.id !== "string" || definition.id === "") throw new Error("A shortcut needs an id.");
        if (definition.on === "keyup" && definition.repeat) throw new Error(`Shortcut "${definition.id}": "repeat" has no meaning for "keyup".`);

        const defaults = definitionBindings(definition);

        // Read them all before any is kept, so that a typo leaves nothing behind.
        for (const text of defaults) {
            const steps = parseBinding(text, platform);
            if (definition.on === "keyup" && steps.length > 1) throw new KeyBindingError(text, 'a sequence can\'t be bound to "keyup": only a single chord can.');
        }

        const command: Command = {
            id: definition.id,
            def: { ...definition },
            defaults,
            entries: [],
            seq: ++seq,
            when: null,
            repeating: definition.repeat === true,
            removed: false,
        };

        command.when = compileCondition(definition.when);

        const list = commands.get(command.id);
        if (list) list.push(command);
        else commands.set(command.id, [command]);

        bind(command);
        listen();
        changed();

        const unregister = (() => {
            if (command.removed) return;
            command.removed = true;

            unbind(command);

            const rest = commands.get(command.id);
            const at = rest ? rest.indexOf(command) : -1;

            if (rest && at >= 0) {
                rest.splice(at, 1);
                if (rest.length === 0) commands.delete(command.id);
            }

            dropDeadPending();
            if (!destroyed) listen();
            changed();
        }) as Registration;

        const update = (live: ShortcutLive) => {
            if (command.removed) return;

            let visible = false;
            const def = command.def as unknown as Record<string, unknown>;

            for (const key of LIVE_KEYS) {
                if (!(key in live)) continue;

                const next = (live as Record<string, unknown>)[key];
                const was = def[key];

                // What a list of commands shows. A new function for `handler`, `within` or `when` is not news.
                if (was !== next && (SHOWN.has(key) || (key === "when" && (typeof next === "string" || typeof was === "string")))) visible = true;

                def[key] = next;
            }

            if ("when" in live) command.when = compileCondition(command.def.when);

            if ("timeout" in live) {
                for (const entry of command.entries) for (let at: TrieNode | null = entry.node; at; at = at.parent) at.wait = -1;
            }

            if ("repeat" in live) {
                const repeating = command.def.repeat === true;

                if (repeating !== command.repeating) {
                    counts.repeat += (repeating ? 1 : -1) * command.entries.length;
                    command.repeating = repeating;
                }
            }

            if (visible) changed();
        };

        Object.defineProperty(unregister, "id", { value: command.id });
        unregister.update = update;

        if (definition.source) {
            let group = sources.get(definition.source);
            if (!group) sources.set(definition.source, (group = new Set()));
            group.add(unregister);
        }

        return unregister;
    }

    function compileCondition(when: ShortcutWhen | undefined): WhenFunction | null {
        if (when === undefined) return null;
        return typeof when === "string" ? compileWhen(when) : when;
    }

    const engine: KeyboardEngine = {
        platform,
        sequenceTimeout,

        get layout() {
            return layout;
        },

        register,

        load(source, definitions) {
            const registered = definitions.map((definition) => register({ ...definition, source }));
            return () => registered.forEach((off) => off());
        },

        unload(source) {
            const group = sources.get(source);
            if (!group) return 0;

            const count = group.size;
            for (const off of [...group]) off();
            sources.delete(source);

            return count;
        },

        run(id, event) {
            const found = commands.get(id);
            if (!found) return false;

            const given = event ?? syntheticEvent();

            for (let index = found.length - 1; index >= 0; index--) {
                const command = found[index];
                if (command.def.enabled === false || !scopeAllows(command.def) || !evaluateWhen(command)) continue;
                if (invoke(command, command.entries[0]?.written, given, "api")) return true;
            }

            return false;
        },

        list(listOptions = {}) {
            const rows: CommandInfo[] = [];

            for (const found of commands.values()) {
                const info = infoOf(found);

                if (listOptions.available !== undefined && info.available !== listOptions.available) continue;
                if (listOptions.scope !== undefined && info.scope !== listOptions.scope) continue;
                if (listOptions.group !== undefined && info.group !== listOptions.group) continue;
                if (listOptions.source !== undefined && info.source !== listOptions.source) continue;

                rows.push(info);
            }

            return rows;
        },

        get(id) {
            const found = commands.get(id);
            return found ? infoOf(found) : undefined;
        },

        find(binding) {
            const steps = parseBinding(binding, platform);
            let node: TrieNode | undefined = roots.down;

            for (const step of steps) {
                node = node.children?.get(stepId(step.mods, step.key));
                if (!node) return [];
            }

            const ids = new Set(node.entries.map((entry) => entry.command.id));
            return [...ids].map((id) => infoOf(commands.get(id) as Command[]));
        },

        conflicts() {
            const found: KeyConflict[] = [];

            const visit = (node: TrieNode, path: KeyStep[]) => {
                if (node.entries.length > 0) {
                    const own = [...new Set(node.entries.map((entry) => entry.command.id))];
                    const text = stepsToBinding(path);

                    // Two commands of one scope with the same keys is a mistake. A scope on top of the global one with the
                    // same keys is shadowing, which is what scopes are for.
                    const byScope = new Map<string, Set<string>>();

                    for (const entry of node.entries) {
                        const scope = entry.command.def.scope ?? "global";
                        let ids = byScope.get(scope);
                        if (!ids) byScope.set(scope, (ids = new Set()));
                        ids.add(entry.command.id);
                    }

                    for (const ids of byScope.values()) if (ids.size > 1) found.push({ binding: text, kind: "same", ids: [...ids] });

                    if (node.children) {
                        const below = new Set<string>();
                        const collect = (from: TrieNode) => {
                            for (const child of from.children?.values() ?? []) {
                                for (const entry of child.entries) below.add(entry.command.id);
                                collect(child);
                            }
                        };

                        collect(node);

                        const ids = [...new Set([...own, ...below])];
                        if (below.size > 0) found.push({ binding: text, kind: "prefix", ids });
                    }
                }

                for (const child of node.children?.values() ?? []) visit(child, [...path, readStepId(child.id)]);
            };

            visit(roots.down, []);
            return found;
        },

        pushScope(name, scopeOptions = {}) {
            const layer: ScopeLayer = { name, exclusive: scopeOptions.exclusive === true };

            scopeStack = [...scopeStack, layer];
            floor = scopeStack.reduce((top, item, index) => (item.exclusive ? index + 1 : top), 0);
            changed();

            return () => {
                const at = scopeStack.indexOf(layer);
                if (at < 0) return;

                scopeStack = scopeStack.filter((item) => item !== layer);
                floor = scopeStack.reduce((top, item, index) => (item.exclusive ? index + 1 : top), 0);
                dropDeadPending();
                changed();
            };
        },

        get scopes() {
            return scopeStack.map((layer) => layer.name);
        },

        setContext(values) {
            const mine = new Map<string, { value: ContextValue }>();

            /** Returns whether anything is different. */
            const apply = (next: Readonly<Record<string, ContextValue>>): boolean => {
                let different = false;

                for (const [key, value] of Object.entries(next)) {
                    const existing = mine.get(key);

                    if (existing) {
                        if (existing.value !== value) {
                            existing.value = value;
                            different = true;
                        }

                        continue;
                    }

                    const layer = { value };
                    mine.set(key, layer);
                    different = true;

                    const layers = contextLayers.get(key);
                    if (layers) layers.push(layer);
                    else contextLayers.set(key, [layer]);
                }

                return different;
            };

            apply(values);
            changed();

            const release = (() => {
                for (const [key, layer] of mine) {
                    const layers = contextLayers.get(key);
                    if (!layers) continue;

                    layers.splice(layers.indexOf(layer), 1);
                    if (layers.length === 0) contextLayers.delete(key);
                }

                mine.clear();
                changed();
            }) as ContextRegistration;

            release.update = (next) => {
                let different = false;

                // Keys that are no longer set are let go; the ones that stay keep their place.
                for (const [key, layer] of [...mine]) {
                    if (key in next) continue;

                    const layers = contextLayers.get(key);

                    if (layers) {
                        layers.splice(layers.indexOf(layer), 1);
                        if (layers.length === 0) contextLayers.delete(key);
                    }

                    mine.delete(key);
                    different = true;
                }

                if (apply(next) || different) changed();
            };

            return release;
        },

        getContext,

        override(id, binding) {
            if (binding === null) overrides.delete(id);
            else overrides.set(id, binding === false ? [] : typeof binding === "string" ? [binding] : [...binding]);

            for (const command of commands.get(id) ?? []) rebind(command);
            changed();
        },

        setOverrides(next) {
            const touched = new Set([...overrides.keys(), ...Object.keys(next)]);

            overrides.clear();

            for (const [id, binding] of Object.entries(next)) {
                if (binding === null) continue;
                overrides.set(id, binding === false ? [] : typeof binding === "string" ? [binding] : [...binding]);
            }

            for (const id of touched) for (const command of commands.get(id) ?? []) rebind(command);
            changed();
        },

        getOverrides() {
            return Object.fromEntries(overrides);
        },

        get pending() {
            return pending?.state ?? null;
        },

        subscribePending(listener) {
            pendingListeners.add(listener);
            return () => void pendingListeners.delete(listener);
        },

        getVersion: () => version,

        subscribe(listener) {
            changeListeners.add(listener);
            return () => void changeListeners.delete(listener);
        },

        trackHeld() {
            let on = true;
            heldRefs++;
            listen();

            return () => {
                if (!on) return;
                on = false;

                heldRefs--;
                if (heldRefs === 0) clearHeld();
                listen();
            };
        },

        isHeld(key) {
            let wanted: string;

            if (key.toLowerCase() === "mod") wanted = platform === "mac" ? "meta" : "control";
            else {
                // A code (`KeyK`) is found by itself; a name (`shift`, `k`, `plus`) as the key it is.
                for (const code of held.keys()) if (code === key) return true;

                try {
                    wanted = parseBinding(key, platform)[0].key;
                } catch {
                    return false;
                }
            }

            for (const name of held.values()) if (name === wanted) return true;
            return false;
        },

        subscribeHeld(listener) {
            heldListeners.add(listener);
            return () => void heldListeners.delete(listener);
        },

        suspend() {
            let on = true;
            suspended++;
            clearPending();

            return () => {
                if (!on) return;
                on = false;
                suspended--;
            };
        },

        dispatch,

        destroy() {
            if (destroyed) return;

            clearPending();
            clearTimeout(timer);
            timer = undefined;
            destroyed = true;

            if (target) {
                const win = blurTarget();

                if (attached.down) target.removeEventListener("keydown", onKeyDown, capture);
                if (attached.up) target.removeEventListener("keyup", onKeyDown, capture);
                if (attached.held) target.removeEventListener("keydown", onHeldDown, true);
                if (heldUpAttached) target.removeEventListener("keyup", onHeldUp, true);
                if (attached.blur) (win ?? target).removeEventListener("blur", onBlur, true);
            }

            commands.clear();
            sources.clear();
            overrides.clear();
            contextLayers.clear();
            changeListeners.clear();
            pendingListeners.clear();
            heldListeners.clear();
        },
    };

    return engine;
}

/* -------------------------------------------------------------------------- */
/*  The shared engine                                                         */
/* -------------------------------------------------------------------------- */

const shared = new WeakMap<EventTarget, KeyboardEngine>();
let detached: KeyboardEngine | null = null;

/**
 * The engine that listens to a target, the same one for everyone who asks: the window by default. Hooks that
 * find no provider use it, so that shortcuts from anywhere in an app share one listener and one keymap.
 *
 * With no window (a server) it is an engine that listens to nothing.
 */
export function getKeyboardEngine(target: EventTarget | null | undefined = typeof window === "undefined" ? null : window): KeyboardEngine {
    if (target === null) return (detached ??= createKeyboardEngine({ target: null }));

    let engine = shared.get(target);

    if (!engine) {
        engine = createKeyboardEngine({ target });
        shared.set(target, engine);
    }

    return engine;
}

/**
 * Keeps the user's keymap changes in a `Storage` (the browser's `localStorage`): loads them now, and saves them
 * whenever they change. Returns what stops it. A storage that throws (private mode, full, blocked) is left alone.
 *
 * @example
 * persistKeymap(engine, "my-app.keymap");
 */
export function persistKeymap(engine: KeyboardEngine, key: string, storage: Pick<Storage, "getItem" | "setItem"> | undefined = typeof localStorage === "undefined" ? undefined : localStorage): () => void {
    if (!storage) return () => {};

    try {
        const saved = storage.getItem(key);
        if (saved) engine.setOverrides(JSON.parse(saved) as Record<string, KeymapOverride>);
    } catch (error) {
        reportError(error);
    }

    let last = JSON.stringify(engine.getOverrides());

    return engine.subscribe(() => {
        const next = JSON.stringify(engine.getOverrides());
        if (next === last) return;

        last = next;

        try {
            storage.setItem(key, next);
        } catch {
            // A full or blocked storage loses the change, and nothing else.
        }
    });
}
