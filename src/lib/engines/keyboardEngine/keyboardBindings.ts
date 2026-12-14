/**
 * Key bindings as text, and everything that can be done with one without an engine: read it, print it for people,
 * write one down from a key press, and tell whether a target takes typing.
 *
 * A binding is written the way people say it: `mod+k`, `ctrl+shift+p`, `shift+/`, `?`, `escape`, and a sequence
 * is chords with spaces between them: `g i`, `ctrl+k ctrl+c`.
 *
 * - Modifiers: `ctrl` (`control`), `alt` (`option`, `opt`), `shift`, `meta` (`cmd`, `command`, `win`, `super`) and
 *   `mod`, which is Command on a Mac and Control everywhere else, so one binding is right on both.
 * - Keys are what `event.key` says, in lower case: `k`, `/`, `enter`, `arrowup`, `f5`. Friendly names work too:
 *   `esc`, `space`, `up`, `plus`, `comma`, `del`, `pgup`.
 * - `[KeyW]` is a physical key (what `event.code` says), for keys that mean a place on the keyboard rather
 *   than a letter: WASD, a numpad, a piano row. It is the same key on every layout.
 *
 * What the key says, and not where it is, is what a binding means by default: `mod+z` is the key that types
 * a Z on this layout. Where a modifier changes what a key types (Option on a Mac, Shift on a symbol, a layout
 * that isn't Latin) the physical key is looked at as well, so `alt+k`, `shift+1` and `ctrl+k` still work.
 */

/** The modifier bits of a step. */
export const CTRL = 1;
export const ALT = 2;
export const SHIFT = 4;
export const META = 8;

export type KeyboardPlatform = "mac" | "windows" | "linux";

/** One press: a key and the modifiers held with it. */
export interface KeyStep {
    /** Lower-case `event.key` (`"k"`, `"arrowdown"`, `" "`), or `"[Code]"` for a physical key. */
    readonly key: string;

    /** `CTRL | ALT | SHIFT | META`. */
    readonly mods: number;
}

/** A binding that can't be read. `message` says what is wrong with it. */
export class KeyBindingError extends Error {
    readonly binding: string;

    constructor(binding: string, problem: string) {
        super(`Invalid key binding "${binding}": ${problem}`);
        this.name = "KeyBindingError";
        this.binding = binding;
    }
}

/* -------------------------------------------------------------------------- */
/*  Platform                                                                  */
/* -------------------------------------------------------------------------- */

/** The platform of this browser, or `"linux"` where there isn't one to ask (the server). */
export function detectPlatform(navigatorLike: Partial<Navigator> | undefined = globalThis.navigator): KeyboardPlatform {
    if (!navigatorLike) return "linux";

    const hinted = (navigatorLike as { userAgentData?: { platform?: string } }).userAgentData?.platform;
    const text = `${hinted ?? ""} ${navigatorLike.platform ?? ""} ${navigatorLike.userAgent ?? ""}`;

    // An iPad with a keyboard is a Mac as far as shortcuts go.
    if (/Mac|iPhone|iPad|iPod/i.test(text)) return "mac";
    if (/Win/i.test(text)) return "windows";
    return "linux";
}

/* -------------------------------------------------------------------------- */
/*  Names                                                                     */
/* -------------------------------------------------------------------------- */

const MODIFIER_ALIASES: Record<string, number> = {
    ctrl: CTRL,
    control: CTRL,
    alt: ALT,
    option: ALT,
    opt: ALT,
    shift: SHIFT,
    meta: META,
    cmd: META,
    command: META,
    win: META,
    windows: META,
    super: META,
};

/** What people write → what `event.key` says (lower case). */
const KEY_ALIASES: Record<string, string> = {
    esc: "escape",
    return: "enter",
    space: " ",
    spacebar: " ",
    up: "arrowup",
    down: "arrowdown",
    left: "arrowleft",
    right: "arrowright",
    del: "delete",
    ins: "insert",
    pgup: "pageup",
    pgdn: "pagedown",
    pgdown: "pagedown",
    plus: "+",
    minus: "-",
    comma: ",",
    period: ".",
    dot: ".",
    slash: "/",
    backslash: "\\",
    backtick: "`",
    equals: "=",
    quote: "'",
    semicolon: ";",
    bksp: "backspace",
    caps: "capslock",
    ctrl: "control",
    opt: "alt",
    option: "alt",
    cmd: "meta",
    command: "meta",
    win: "meta",
    windows: "meta",
    super: "meta",
};

/** Names an old browser gives to keys (and their modern names). `event.key` is run through this. */
const LEGACY_KEYS: Record<string, string> = {
    esc: "escape",
    del: "delete",
    left: "arrowleft",
    right: "arrowright",
    up: "arrowup",
    down: "arrowdown",
    spacebar: " ",
    os: "meta",
    win: "meta",
    apps: "contextmenu",
    decimal: ".",
    multiply: "*",
    add: "+",
    subtract: "-",
    divide: "/",
};

/** The named keys of `KeyboardEvent.key` (UI Events), lower case. A typo in a binding is better caught than silent. */
const NAMED_KEYS = new Set(
    (
        "alt altgraph capslock control fn fnlock meta numlock scrolllock shift symbol symbollock hyper super " +
        "enter tab arrowdown arrowleft arrowright arrowup end home pagedown pageup backspace clear copy crsel cut " +
        "delete eraseeof exsel insert paste redo undo accept again attn cancel contextmenu escape execute find " +
        "finish help pause play props select zoomin zoomout brightnessdown brightnessup eject logoff power " +
        "poweroff printscreen hibernate standby wakeup audiovolumedown audiovolumeup audiovolumemute " +
        "mediaplaypause mediaplay mediapause mediastop mediatracknext mediatrackprevious mediafastforward " +
        "mediarewind mediarecord browserback browserforward browserhome browserrefresh browsersearch " +
        "browserstop browserfavorites dead compose process kanamode"
    ).split(" "),
);

const MODIFIER_KEYS = new Set(["shift", "control", "alt", "meta", "altgraph", "capslock", "numlock", "scrolllock", "fn", "fnlock", "hyper", "super", "symbol", "symbollock"]);

/** The modifier a modifier key is, as bits. A press of Shift reports `shiftKey`, which is not a modifier *of* it. */
const SELF_MASK: Record<string, number> = { shift: SHIFT, control: CTRL, alt: ALT, meta: META };

const PHYSICAL = /^\[([A-Za-z][A-Za-z0-9]*)\]$/;

/** Whether this key (as `normalizeEventKey` gives it) only holds a modifier down. */
export function isModifierKey(key: string): boolean {
    return MODIFIER_KEYS.has(key);
}

/** The modifier bits that pressing this key sets on its own event, to leave out when matching. */
export function selfModifier(key: string): number {
    return SELF_MASK[key] ?? 0;
}

const lowered = new Map<string, string>();

/** `event.key` as bindings spell it: lower case, with an old browser's names made modern. Remembered, so it allocates once per key. */
export function normalizeEventKey(key: string): string {
    if (key.length === 1) return key.toLowerCase();

    let found = lowered.get(key);

    if (found === undefined) {
        const lower = key.toLowerCase();
        found = LEGACY_KEYS[lower] ?? lower;
        if (lowered.size < 512) lowered.set(key, found);
    }

    return found;
}

/** Whether a key is a letter or digit of the Latin alphabet: what a binding means by its name, wherever it is. */
export function isAsciiAlnum(key: string): boolean {
    if (key.length !== 1) return false;

    const code = key.charCodeAt(0);
    return (code >= 97 && code <= 122) || (code >= 48 && code <= 57);
}

/** A key that types one character, and not a cased letter: `?`, `+`, `1`, space. Shift is already in what it types. */
export function isSymbolKey(key: string): boolean {
    return key.length === 1 && key.toLowerCase() === key.toUpperCase();
}

/** What the punctuation keys type on a US keyboard, for where nothing better is known. */
const US_PUNCTUATION: Record<string, string> = {
    Backquote: "`",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backslash: "\\",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
};

/**
 * The key a physical key has on a Latin layout, to look at when what the event says can't be matched to a
 * binding (Option on a Mac types `˚` for K; a Cyrillic layout types `л`). `layout` is the browser's own map of
 * this keyboard where it has one, and is trusted only where it says something Latin.
 */
export function codeToKey(code: string, layout: ReadonlyMap<string, string> | null): string | null {
    const mapped = layout?.get(code);
    if (mapped && mapped.length === 1 && mapped.charCodeAt(0) < 128) return mapped.toLowerCase();

    if (code.length === 4 && code.startsWith("Key")) return code[3].toLowerCase();
    if (code.length === 6 && code.startsWith("Digit")) return code[5];

    return US_PUNCTUATION[code] ?? null;
}

/** What identifies a step in the keymap: the modifiers as one letter, then the key. */
export function stepId(mods: number, key: string): string {
    return String.fromCharCode(97 + mods) + key;
}

/** The modifiers and the key of a `stepId`. */
export function readStepId(id: string): KeyStep {
    return { mods: id.charCodeAt(0) - 97, key: id.slice(1) };
}

const physicalNames = new Map<string, string>();

/**
 * The `stepId`s that a key press can be looked up under, most exact first: what the key says; what it says
 * without Shift, where Shift is part of the character (`?`); the key it is by position, where the modifier
 * changed what it says (Option on a Mac, a Cyrillic layout) or Shift changed it into a symbol; and, when
 * anything is bound by position, that.
 */
export function matchIdsFor(
    event: Pick<KeyboardEvent, "code">,
    key: string,
    mods: number,
    layout: ReadonlyMap<string, string> | null,
    physical: boolean,
): string[] {
    const ids = [stepId(mods, key)];

    if (mods & SHIFT && isSymbolKey(key)) ids.push(stepId(mods & ~SHIFT, key));

    // Where the key typed something else (a modifier changed it, the layout is not Latin), or nothing (a dead key).
    if ((mods !== 0 || key === "dead" || key === "unidentified") && !isAsciiAlnum(key)) {
        const fallback = codeToKey(event.code, layout);
        if (fallback !== null && fallback !== key) ids.push(stepId(mods, fallback));
    }

    if (physical && event.code) ids.push(stepId(mods, physicalKeyName(event.code)));

    return ids;
}

/** The name a physical key has in a binding (`KeyW` is `[KeyW]`), made once for each. */
export function physicalKeyName(code: string): string {
    let name = physicalNames.get(code);

    if (name === undefined) {
        name = `[${code}]`;
        if (physicalNames.size < 256) physicalNames.set(code, name);
    }

    return name;
}

/* -------------------------------------------------------------------------- */
/*  Reading                                                                   */
/* -------------------------------------------------------------------------- */

const cache = new Map<string, readonly KeyStep[]>();

function parseChord(binding: string, chord: string, platform: KeyboardPlatform): KeyStep {
    let modifiers: string[];
    let token: string;

    if (chord === "+") {
        token = "+";
        modifiers = [];
    } else if (chord.endsWith("++")) {
        token = "+";
        modifiers = chord.slice(0, -2).split("+");
    } else if (chord.endsWith("+")) {
        throw new KeyBindingError(binding, `"${chord}" ends with "+", and there is no key after it (write the plus key as "plus").`);
    } else {
        modifiers = chord.split("+");
        token = modifiers.pop() as string;
    }

    let mods = 0;

    for (const name of modifiers) {
        const lower = name.toLowerCase();
        const bit = lower === "mod" ? (platform === "mac" ? META : CTRL) : MODIFIER_ALIASES[lower];

        if (bit === undefined) {
            throw new KeyBindingError(binding, name === "" ? `"${chord}" has an empty part.` : `"${name}" is not a modifier (ctrl, alt, shift, meta, mod).`);
        }

        mods |= bit;
    }

    if (token === "") throw new KeyBindingError(binding, `"${chord}" has no key.`);

    if (PHYSICAL.test(token)) return { key: token, mods };

    const lower = token.toLowerCase();

    // `mod` on its own is the platform's main modifier key, as `shift` is the Shift key.
    const key = lower === "mod" ? (platform === "mac" ? "meta" : "control") : (KEY_ALIASES[lower] ?? lower);

    if (key.length > 1 && !NAMED_KEYS.has(key) && !/^f([1-9]|[12][0-9]|3[0-5])$/.test(key)) {
        throw new KeyBindingError(binding, `"${token}" is not a key (names: enter, escape, space, arrowup, f5, … or a single character).`);
    }

    // A binding of the modifier key alone ("shift", "alt") is about that key, not about a modifier held with it.
    return { key, mods };
}

/**
 * The steps of a binding. `mod` becomes Command on a Mac and Control elsewhere. Throws `KeyBindingError` for
 * text that isn't one. Results are remembered.
 *
 * @example
 * parseBinding("ctrl+k ctrl+c", "windows"); // two steps
 */
export function parseBinding(binding: string, platform: KeyboardPlatform = detectPlatform()): readonly KeyStep[] {
    const id = `${platform}\u0000${binding}`;
    const known = cache.get(id);
    if (known) return known;

    const chords = binding.trim().split(/\s+/);
    if (binding.trim() === "") throw new KeyBindingError(binding, "it is empty.");

    const steps = Object.freeze(chords.map((chord) => Object.freeze(parseChord(binding, chord, platform))));

    if (cache.size > 2000) cache.clear();
    cache.set(id, steps);

    return steps;
}

/** What the structured form (`{ key: "d", alt: true }`) of a chord says. */
export interface KeyStepSpec {
    /** The key, as in a binding: `"k"`, `"enter"`, `"[KeyW]"`. */
    key: string;

    /** @default false */
    ctrl?: boolean;

    /** @default false */
    alt?: boolean;

    /** @default false */
    shift?: boolean;

    /** @default false */
    meta?: boolean;

    /** Command on a Mac, Control elsewhere. @default false */
    mod?: boolean;
}

/** A sequence in structured form as a binding's text. */
export function chordToBinding(chord: readonly KeyStepSpec[]): string {
    if (chord.length === 0) throw new KeyBindingError("", "a chord needs at least one step.");

    return chord
        .map((step) => {
            const parts = [step.mod && "mod", step.ctrl && "ctrl", step.alt && "alt", step.shift && "shift", step.meta && "meta"].filter(Boolean);
            return [...parts, step.key === " " ? "space" : step.key === "+" ? "plus" : step.key].join("+");
        })
        .join(" ");
}

/** The names of the bits in a step, in the order they are written. */
function modifierNames(mods: number): string[] {
    const names: string[] = [];

    if (mods & CTRL) names.push("ctrl");
    if (mods & ALT) names.push("alt");
    if (mods & SHIFT) names.push("shift");
    if (mods & META) names.push("meta");

    return names;
}

/**
 * The modifiers of a step as a binding's start: `"mod+shift"`, or `""` for none. With `portable`, the platform's
 * main modifier is `mod`; without it, it is `meta` on a Mac and `ctrl` elsewhere.
 */
export function modifiersToBinding(mods: number, platform: KeyboardPlatform = detectPlatform(), portable = true): string {
    const primary = platform === "mac" ? META : CTRL;
    const names: string[] = [];

    if (portable && mods & primary) {
        names.push("mod");
        mods &= ~primary;
    }

    names.push(...modifierNames(mods));
    return names.join("+");
}

const keyName = (key: string) => (key === " " ? "space" : key === "+" ? "plus" : key);

/** The binding a list of steps is, in one fixed spelling: what two spellings of the same binding have in common. */
export function stepsToBinding(steps: readonly KeyStep[]): string {
    return steps.map((step) => [...modifierNames(step.mods), keyName(step.key)].join("+")).join(" ");
}

/**
 * A binding in one fixed spelling for the platform: `mod` resolved, modifiers in the same order, names in lower
 * case. Two bindings that press the same keys are equal after it.
 *
 * @example
 * normalizeBinding("Cmd+Shift+P", "mac"); // "shift+meta+p"
 */
export function normalizeBinding(binding: string, platform: KeyboardPlatform = detectPlatform()): string {
    return stepsToBinding(parseBinding(binding, platform));
}

/* -------------------------------------------------------------------------- */
/*  Showing                                                                   */
/* -------------------------------------------------------------------------- */

/** One key of a chord, as shown to a person. */
export interface KeyLabel {
    /** What is printed: `⌘`, `Ctrl`, `K`, `↑`. */
    text: string;

    /** What it is called, for a screen reader: `Command`, `Control`, `K`, `Up arrow`. */
    name: string;

    kind: "modifier" | "key";
}

const MAC_MODIFIERS: Record<number, KeyLabel> = {
    [CTRL]: { text: "⌃", name: "Control", kind: "modifier" },
    [ALT]: { text: "⌥", name: "Option", kind: "modifier" },
    [SHIFT]: { text: "⇧", name: "Shift", kind: "modifier" },
    [META]: { text: "⌘", name: "Command", kind: "modifier" },
};

const OTHER_MODIFIERS = (platform: KeyboardPlatform): Record<number, KeyLabel> => ({
    [CTRL]: { text: "Ctrl", name: "Control", kind: "modifier" },
    [ALT]: { text: "Alt", name: "Alt", kind: "modifier" },
    [SHIFT]: { text: "Shift", name: "Shift", kind: "modifier" },
    [META]: platform === "windows" ? { text: "Win", name: "Windows", kind: "modifier" } : { text: "Super", name: "Super", kind: "modifier" },
});

const KEY_LABELS: Record<string, { text: string; name: string; mac?: string }> = {
    " ": { text: "Space", name: "Space" },
    enter: { text: "Enter", name: "Enter", mac: "↩" },
    escape: { text: "Esc", name: "Escape" },
    tab: { text: "Tab", name: "Tab", mac: "⇥" },
    backspace: { text: "Backspace", name: "Backspace", mac: "⌫" },
    delete: { text: "Del", name: "Delete", mac: "⌦" },
    arrowup: { text: "↑", name: "Up arrow" },
    arrowdown: { text: "↓", name: "Down arrow" },
    arrowleft: { text: "←", name: "Left arrow" },
    arrowright: { text: "→", name: "Right arrow" },
    pageup: { text: "PgUp", name: "Page up", mac: "⇞" },
    pagedown: { text: "PgDn", name: "Page down", mac: "⇟" },
    home: { text: "Home", name: "Home", mac: "↖" },
    end: { text: "End", name: "End", mac: "↘" },
    insert: { text: "Ins", name: "Insert" },
    contextmenu: { text: "Menu", name: "Context menu" },
    capslock: { text: "Caps", name: "Caps lock", mac: "⇪" },
    "+": { text: "+", name: "Plus" },
    "-": { text: "−", name: "Minus" },
    ",": { text: ",", name: "Comma" },
    ".": { text: ".", name: "Period" },
    "/": { text: "/", name: "Slash" },
    "\\": { text: "\\", name: "Backslash" },
};

function labelKey(key: string, platform: KeyboardPlatform): KeyLabel {
    const physical = PHYSICAL.exec(key);

    if (physical) {
        const code = physical[1];
        const text = code.startsWith("Key") ? code.slice(3) : code.startsWith("Digit") ? code.slice(5) : code;
        return { text, name: text, kind: "key" };
    }

    const known = KEY_LABELS[key];

    if (known) {
        const text = platform === "mac" && known.mac ? known.mac : known.text;
        return { text, name: known.name, kind: "key" };
    }

    if (/^f\d+$/.test(key)) return { text: key.toUpperCase(), name: key.toUpperCase(), kind: "key" };
    if (key.length === 1) return { text: key.toUpperCase(), name: key.toUpperCase(), kind: "key" };

    const text = key.charAt(0).toUpperCase() + key.slice(1);
    return { text, name: text, kind: "key" };
}

/** The keys of one chord, as printed on a keyboard of this platform: modifiers first. */
export function formatChord(step: KeyStep, platform: KeyboardPlatform = detectPlatform()): KeyLabel[] {
    const table = platform === "mac" ? MAC_MODIFIERS : OTHER_MODIFIERS(platform);
    const labels: KeyLabel[] = [];

    // A Mac prints ⌃⌥⇧⌘; elsewhere it is Ctrl+Alt+Shift+Win.
    for (const bit of [CTRL, ALT, SHIFT, META]) if (step.mods & bit) labels.push(table[bit]);

    // The modifier alone, as a key of its own, is the key with its name.
    if (isModifierKey(step.key) && SELF_MASK[step.key]) labels.push(table[SELF_MASK[step.key]]);
    else labels.push(labelKey(step.key, platform));

    return labels;
}

/** A binding as a list of chords, each a list of printable keys. */
export function formatBindingParts(binding: string, platform: KeyboardPlatform = detectPlatform()): KeyLabel[][] {
    return parseBinding(binding, platform).map((step) => formatChord(step, platform));
}

export interface FormatBindingOptions {
    /** @default the platform of this browser */
    platform?: KeyboardPlatform;

    /** Between the chords of a sequence. @default " " */
    sequenceSeparator?: string;
}

/**
 * A binding as people read it: `⌘⇧K` on a Mac, `Ctrl+Shift+K` elsewhere. A sequence reads `G I`.
 *
 * @example
 * formatBinding("mod+shift+k", { platform: "mac" }); // "⇧⌘K"
 * formatBinding("mod+shift+k", { platform: "windows" }); // "Ctrl+Shift+K"
 */
export function formatBinding(binding: string, { platform = detectPlatform(), sequenceSeparator = " " }: FormatBindingOptions = {}): string {
    const joiner = platform === "mac" ? "" : "+";

    return formatBindingParts(binding, platform)
        .map((chord) => chord.map((label) => label.text).join(joiner))
        .join(sequenceSeparator);
}

/* -------------------------------------------------------------------------- */
/*  Writing one down                                                          */
/* -------------------------------------------------------------------------- */

/** The part of a `KeyboardEvent` that tells the key: what `eventToBinding` needs, so it can be given less. */
export type KeyEventLike = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey">;

/** The modifiers held on an event, as bits. */
export function eventMods(event: Pick<KeyboardEvent, "ctrlKey" | "altKey" | "shiftKey" | "metaKey">): number {
    return (event.ctrlKey ? CTRL : 0) | (event.altKey ? ALT : 0) | (event.shiftKey ? SHIFT : 0) | (event.metaKey ? META : 0);
}

export interface EventToBindingOptions {
    /** @default the platform of this browser */
    platform?: KeyboardPlatform;

    /** What `codeToKey` is given: the browser's map of this keyboard. */
    layout?: ReadonlyMap<string, string> | null;

    /**
     * Write the platform's main modifier (Command on a Mac, Control elsewhere) as `mod`, so what was recorded
     * works on the other platforms too.
     *
     * @default true
     */
    portable?: boolean;
}

/**
 * The binding that a key press is: what a "press the shortcut you want" field stores. `null` for a press of a
 * modifier on its own, which is not a shortcut yet.
 *
 * It says what the key types, with two exceptions that keep it the same on every keyboard. A key that is
 * changed by Option or Control on this layout (a Mac's `˚`) is written as the letter it is, and Shift is left
 * out of a key it only shifts into (`?`, not `shift+?`).
 *
 * @example
 * element.addEventListener("keydown", (event) => {
 *     const binding = eventToBinding(event); // "mod+shift+p"
 * });
 */
export function eventToBinding(event: KeyEventLike, { platform = detectPlatform(), layout = null, portable = true }: EventToBindingOptions = {}): string | null {
    let key = normalizeEventKey(event.key);
    let mods = eventMods(event);

    if (isModifierKey(key)) return null;

    // Where the key typed something that is not what it is called (Option on a Mac, a Cyrillic layout), or typed
    // nothing, say which key it is. Shift on its own only shifts: what it typed is the key.
    const fallback = codeToKey(event.code, layout);
    let named = false;

    if ((mods & ~SHIFT) !== 0 && !isAsciiAlnum(key) && fallback) {
        key = fallback;
        named = true;
    } else if (key === "dead" || key === "unidentified") {
        key = fallback ?? (event.code ? `[${event.code}]` : key);
        named = true;
    }

    // Shift is in what a symbol typed (`?`, not `shift+?`), unless it was looked up by position.
    if (mods & SHIFT && isSymbolKey(key) && !named) mods &= ~SHIFT;

    return [modifiersToBinding(mods, platform, portable), keyName(key)].filter(Boolean).join("+");
}
