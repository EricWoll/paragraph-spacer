"use client";

import { Fragment, useSyncExternalStore, type ComponentProps, type ReactNode } from "react";

import { formatBindingParts, type KeyboardPlatform } from "@/lib/engines/keyboardEngine/keyboardBindings";
import { reportError } from "@/lib/tools/reportError.tools";
import { useCommand } from "@/lib/engines/keyboardEngine/reactKeyboardHook";
import { useKeyboardEngineContext } from "@/lib/engines/keyboardEngine/reactKeyboardProvider";

export interface KbdProps extends Omit<ComponentProps<"kbd">, "children"> {
    /** The keys to show: `"mod+shift+k"`, `"g i"`. */
    binding?: string;

    /** Show the keys of a command instead, as they are now: the user's, if they changed them. Nothing is shown while it has none. */
    command?: string;

    /** Which of the command's bindings, when it has several. @default 0 */
    index?: number;

    /** The keyboard to print for: `⌘K` on a Mac, `Ctrl+K` elsewhere. @default the engine's, which is this browser's */
    platform?: KeyboardPlatform;

    /** Between the keys of a chord. @default "+" except on a Mac, where there is none */
    separator?: ReactNode;

    /** Between the chords of a sequence. @default " " */
    sequenceSeparator?: ReactNode;

    /** Shown when there are no keys to show. @default nothing */
    fallback?: ReactNode;
}

const never = () => () => {};

/** A binding that can't be read is reported once, not on every render. */
const reported = new Set<string>();

/**
 * A shortcut as it is printed on keys: `⌘⇧K` on a Mac, `Ctrl+Shift+K` elsewhere, `G` then `I`. Give it the
 * `binding`, or the `command` and it shows the keys the command has now, and follows when the user rebinds it.
 *
 * A text that isn't a binding shows the `fallback` and is reported (`reportError`), once. It is unstyled. Each key is a `<kbd>` of its own inside one `<kbd>`, which is how HTML spells a combination
 * (style `kbd` as keycaps, or `[data-key]`). Style hooks: `data-slot` (`kbd`, `kbd-keys`, `kbd-chord`, `kbd-key`,
 * `kbd-separator`, `kbd-spoken`), `data-platform`, `data-binding`, and `data-kind` on each key. A screen reader hears the words (`Command Shift K`), not the
 * symbols. Rendered on a server it shows the non-Mac keys, and corrects itself on the client.
 *
 * @example
 * <Kbd binding="mod+k" className="rounded border px-1 text-xs" />
 * <button>Save <Kbd command="file.save" /></button>
 */
export function Kbd({ binding, command, index = 0, platform, separator, sequenceSeparator = " ", fallback = null, ...props }: KbdProps) {
    const engine = useKeyboardEngineContext();
    const known = useCommand(command ?? "");
    const detected = useSyncExternalStore(never, () => engine.platform, () => "linux" as const);

    const resolved = platform ?? detected;
    const text = binding ?? (command === undefined ? undefined : known?.bindings[index]);

    if (!text) return <>{fallback}</>;

    let chords: ReturnType<typeof formatBindingParts>;

    try {
        chords = formatBindingParts(text, resolved);
    } catch (error) {
        // Keys are printed to be looked at: a text that isn't a binding is a mistake to hear about, not a reason to take the page down.
        if (!reported.has(text)) {
            if (reported.size > 100) reported.clear();
            reported.add(text);
            reportError(error);
        }

        return <>{fallback}</>;
    }

    const between = separator ?? (resolved === "mac" ? null : "+");

    const spoken = chords.map((chord) => chord.map((key) => key.name).join(" ")).join(" then ");

    return (
        <kbd data-slot="kbd" {...props} data-platform={resolved} data-binding={text}>
            <span aria-hidden="true" data-slot="kbd-keys">
                {chords.map((chord, chordIndex) => (
                    <Fragment key={chordIndex}>
                        {chordIndex > 0 && sequenceSeparator}
                        <span data-slot="kbd-chord" data-chord="">
                            {chord.map((key, keyIndex) => (
                                <Fragment key={keyIndex}>
                                    {keyIndex > 0 && between !== null && <span data-slot="kbd-separator" data-separator="">{between}</span>}
                                    <kbd data-slot="kbd-key" data-key="" data-kind={key.kind}>
                                        {key.text}
                                    </kbd>
                                </Fragment>
                            ))}
                        </span>
                    </Fragment>
                ))}
            </span>
            <span data-slot="kbd-spoken" className="sr-only">{spoken}</span>
        </kbd>
    );
}
