// @docs-page
"use client";

import {
    createContext,
    use,
    useLayoutEffect,
    useId,
    useMemo,
    useRef,
    useState,
    type ComponentProps,
    type KeyboardEvent,
    type MouseEvent,
    type Ref,
} from "react";

import { cn } from "@/lib/tools/cn.tools";
import { mergeRefs } from "@/lib/tools/react/mergeRefs.tools.react";
import { Slot } from "@/components/ui/slot/slot.components";
import { useControllableState } from "@/hooks/useControllableState.hooks";

/* -------------------------------------------------------------------------- */
/*  Context                                                                   */
/* -------------------------------------------------------------------------- */

type Orientation = "horizontal" | "vertical";
type ActivationMode = "automatic" | "manual";

interface TabsContextValue {
    /** The selected tab's value. `""` only if there are no tabs. */
    value: string;

    /** Select a tab. Fires `onValueChange` if it's a different one. */
    setValue: (value: string) => void;

    orientation: Orientation;
    activationMode: ActivationMode;
    baseId: string;
    /** The tab that holds the list's one tab stop when the selected one can't (disabled, missing). Empty otherwise. */
    tabStop: string;
}

const TabsContext = createContext<TabsContextValue | null>(null);

/** Read and control the nearest <Tabs> from anywhere inside it. */
export function useTabs(): TabsContextValue {
    const context = use(TabsContext);

    if (!context) {
        throw new Error("Tabs parts must be rendered inside <Tabs>.");
    }

    return context;
}

// `aria-controls` is an ID list, so a value with a space would split in two.
const part = (baseId: string, kind: "tab" | "panel", value: string) =>
    `${baseId}-${kind}-${value.replace(/\s+/g, "_")}`;

const ENABLED_TAB = '[role="tab"]:not([aria-disabled="true"])';

/* -------------------------------------------------------------------------- */
/*  Tabs (root)                                                               */
/* -------------------------------------------------------------------------- */

export interface TabsProps
    extends Omit<ComponentProps<"div">, "defaultValue" | "dir"> {
    /** Controlled selected tab. Pair it with `onValueChange`. */
    value?: string;

    /**
     * Initial selected tab when uncontrolled. Leave both this and `value` out
     * and the first enabled tab is selected.
     */
    defaultValue?: string;

    /** Called when the user picks a different tab. Not called on mount. */
    onValueChange?: (value: string) => void;

    /**
     * Which arrow keys move between tabs.
     * @default "horizontal"
     */
    orientation?: Orientation;

    /**
     * - `"automatic"`: arrow keys select the tab they land on.
     * - `"manual"`: arrow keys only move focus; Enter or Space selects.
     *   Use this if showing a panel is slow or has side effects.
     *
     * @default "automatic"
     */
    activationMode?: ActivationMode;
}

/**
 * Tabs. Put a <TabsList> of <TabsTrigger>s and one <TabsContent> per trigger
 * inside; they pair up by `value`. They can be nested in your own wrappers,
 * wherever you like.
 *
 * Arrow keys, Home and End move between tabs (wrapping, skipping disabled
 * ones). Only the selected tab is in the Tab order, and the panels are wired
 * up with the right ARIA roles and ids.
 *
 * Unstyled. Style hooks: `data-slot` (`tabs`, `tabs-list`, `tabs-trigger`, `tabs-content`), `data-orientation` on
 * every part, `data-state="active|inactive"` on triggers and panels, `data-disabled` on triggers.
 *
 * @example
 * <Tabs defaultValue="account">
 *     <TabsList aria-label="Settings">
 *         <TabsTrigger value="account">Account</TabsTrigger>
 *         <TabsTrigger value="billing">Billing</TabsTrigger>
 *     </TabsList>
 *     <TabsContent value="account">…</TabsContent>
 *     <TabsContent value="billing">…</TabsContent>
 * </Tabs>
 *
 * @example
 * // Controlled
 * <Tabs value={tab} onValueChange={setTab}>…</Tabs>
 */
function Tabs({
    value: valueProp,
    defaultValue,
    onValueChange,
    orientation = "horizontal",
    activationMode = "automatic",
    ref,
    ...props
}: TabsProps) {
    const baseId = useId();
    const rootRef = useRef<HTMLDivElement | null>(null);

    const [selected, setSelected] = useControllableState({
        value: valueProp,
        defaultValue: defaultValue ?? "",
        onChange: onValueChange,
    });

    // With no value at all, select the first enabled tab. It's read from the
    // DOM before paint, so there is no flash of an empty panel.
    const [fallback, setFallback] = useState("");
    const value = selected || fallback;

    useLayoutEffect(() => {
        if (value) return;

        const first = Array.from(
            rootRef.current?.querySelectorAll<HTMLElement>(ENABLED_TAB) ?? [],
        ).find((tab) => tab.dataset.tabs === baseId);

        if (first?.dataset.value) setFallback(first.dataset.value);
    });

    // Roving tabindex needs one tab stop. If the selected tab is disabled or doesn't exist
    // (a stale `value`), the list would have none and keyboard users couldn't reach it:
    // the first enabled tab takes it instead.
    const [tabStop, setTabStop] = useState("");

    useLayoutEffect(() => {
        const enabled = Array.from(
            rootRef.current?.querySelectorAll<HTMLElement>(ENABLED_TAB) ?? [],
        ).filter((tab) => tab.dataset.tabs === baseId);

        const holder = enabled.find((tab) => tab.dataset.value === value) ?? enabled[0];
        const next = holder && holder.dataset.value !== value ? (holder.dataset.value ?? "") : "";

        setTabStop((previous) => (previous === next ? previous : next));
    });

    const setRef = useMemo(
        () => mergeRefs<HTMLDivElement>(rootRef, ref),
        [ref],
    );

    const context = useMemo<TabsContextValue>(
        () => ({
            value,
            setValue: setSelected,
            orientation,
            activationMode,
            baseId,
            tabStop,
        }),
        [value, setSelected, orientation, activationMode, baseId, tabStop],
    );

    return (
        <TabsContext value={context}>
            <div data-slot="tabs" {...props} ref={setRef} data-orientation={orientation} />
        </TabsContext>
    );
}

Tabs.displayName = "Tabs";

/* -------------------------------------------------------------------------- */
/*  List                                                                      */
/* -------------------------------------------------------------------------- */

export type TabsListProps = Omit<ComponentProps<"div">, "role">;

/**
 * The row (or column) of triggers. Handles the keyboard. Give it an
 * `aria-label` when the page has more than one set of tabs.
 */
function TabsList({ onKeyDown, ref, ...props }: TabsListProps) {
    const { orientation, activationMode } = useTabs();

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        onKeyDown?.(event);
        if (event.defaultPrevented) return;

        const list = event.currentTarget;
        const tabs = Array.from(list.querySelectorAll<HTMLElement>(ENABLED_TAB));
        const focused = (event.target as HTMLElement).closest<HTMLElement>(
            '[role="tab"]',
        );
        const current = focused ? tabs.indexOf(focused) : -1;
        if (current === -1) return;

        const rtl =
            orientation === "horizontal" &&
            list.ownerDocument.defaultView?.getComputedStyle(list).direction ===
                "rtl";
        const [back, forward] =
            orientation === "vertical"
                ? ["ArrowUp", "ArrowDown"]
                : rtl
                  ? ["ArrowRight", "ArrowLeft"]
                  : ["ArrowLeft", "ArrowRight"];

        let next: number;

        switch (event.key) {
            case forward:
                next = (current + 1) % tabs.length;
                break;
            case back:
                next = (current - 1 + tabs.length) % tabs.length;
                break;
            case "Home":
                next = 0;
                break;
            case "End":
                next = tabs.length - 1;
                break;
            default:
                return;
        }

        event.preventDefault();
        tabs[next].focus();

        // Activate with a click, so an `asChild` <Link> navigates too.
        if (activationMode === "automatic") tabs[next].click();
    };

    return (
        <div
            data-slot="tabs-list"
            {...props}
            ref={ref}
            role="tablist"
            aria-orientation={orientation}
            data-orientation={orientation}
            onKeyDown={handleKeyDown}
        />
    );
}

TabsList.displayName = "Tabs.List";

/* -------------------------------------------------------------------------- */
/*  Trigger                                                                   */
/* -------------------------------------------------------------------------- */

export interface TabsTriggerProps
    extends Omit<ComponentProps<"button">, "role" | "value" | "type"> {
    /** Which <TabsContent> this selects. Unique within one <Tabs>. */
    value: string;

    /** Can't be selected or reached with the arrow keys. @default false */
    disabled?: boolean;

    /** Render your own element (e.g. a router <Link>) instead of a <button>. */
    asChild?: boolean;
}

/**
 * One tab. Style it with `data-[state=active]:` and `data-[state=inactive]:`, or on `[data-slot="tabs-trigger"]`.
 */
function TabsTrigger({
    value,
    disabled = false,
    asChild = false,
    onClick,
    ref,
    children,
    ...props
}: TabsTriggerProps) {
    const tabs = useTabs();
    const selected = tabs.value === value;

    const triggerProps = {
        "data-slot": "tabs-trigger",
        ...props,
        id: part(tabs.baseId, "tab", value),
        role: "tab",
        "aria-selected": selected,
        "aria-controls": selected ? part(tabs.baseId, "panel", value) : undefined,
        "aria-disabled": disabled || undefined,
        // Roving tabindex: Tab enters the list once, arrows do the rest.
        tabIndex: (tabs.tabStop || tabs.value) === value ? 0 : -1,
        "data-tabs": tabs.baseId,
        "data-value": value,
        "data-state": selected ? "active" : "inactive",
        "data-orientation": tabs.orientation,
        "data-disabled": disabled || undefined,
        onClick: (event: MouseEvent<HTMLButtonElement>) => {
            onClick?.(event);
            if (event.defaultPrevented || disabled) return;

            tabs.setValue(value);
        },
    };

    if (asChild) {
        return (
            <Slot {...triggerProps} ref={ref as Ref<HTMLElement>}>
                {children}
            </Slot>
        );
    }

    return (
        <button {...triggerProps} type="button" disabled={disabled} ref={ref}>
            {children}
        </button>
    );
}

TabsTrigger.displayName = "Tabs.Trigger";

/* -------------------------------------------------------------------------- */
/*  Content                                                                   */
/* -------------------------------------------------------------------------- */

export interface TabsContentProps
    extends Omit<ComponentProps<"div">, "role" | "id"> {
    /** The <TabsTrigger> that shows this panel. */
    value: string;

    /**
     * Keep the panel in the DOM, hidden, while another tab is selected. Its
     * state (form inputs, scroll, video) survives, but it keeps rendering.
     * Off, it unmounts and starts fresh each time.
     *
     * @default false
     */
    keepMounted?: boolean;
}

/**
 * The panel for one tab. Style it with `data-[state=active]:`.
 */
function TabsContent({
    value,
    keepMounted = false,
    className,
    children,
    ref,
    ...props
}: TabsContentProps) {
    const tabs = useTabs();
    const active = tabs.value === value;

    if (!active && !keepMounted) return null;

    return (
        <div
            data-slot="tabs-content"
            tabIndex={active ? 0 : -1}
            {...props}
            ref={ref}
            id={part(tabs.baseId, "panel", value)}
            role="tabpanel"
            aria-labelledby={part(tabs.baseId, "tab", value)}
            hidden={!active}
            data-state={active ? "active" : "inactive"}
            data-orientation={tabs.orientation}
            // A `flex` or `grid` class would otherwise beat the `hidden` attribute.
            className={cn("[&[hidden]]:hidden", className)}
        >
            {children}
        </div>
    );
}

TabsContent.displayName = "Tabs.Content";

/* -------------------------------------------------------------------------- */
/*  Compound export                                                           */
/* -------------------------------------------------------------------------- */

Tabs.List = TabsList;
Tabs.Trigger = TabsTrigger;
Tabs.Content = TabsContent;

export { Tabs, TabsList, TabsTrigger, TabsContent };
