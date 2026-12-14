// @docs-page
"use client";

import {
    createContext,
    use,
    useCallback,
    useEffect,
    useId,
    useLayoutEffect,
    useMemo,
    useRef,
    type ComponentProps,
    type KeyboardEvent,
    type MouseEvent,
    type PointerEvent,
    type ReactNode,
    type Ref,
    type RefObject,
} from "react";

import { cn } from "@/lib/tools/cn.tools";
import { mergeRefs } from "@/lib/tools/react/mergeRefs.tools.react";
import { Slot } from "@/components/ui/slot/slot.components";
import { useControllableState } from "@/hooks/useControllableState.hooks";
import {
    useAnchoredPosition,
    type Align,
    type Side,
} from "@/hooks/useAnchoredPosition.hooks";
import { useOutsidePress } from "@/hooks/useOutsidePress.hooks";
import { usePopoverVisibility } from "@/hooks/usePopoverVisibility.hooks";

export type { Align, Side };

/* -------------------------------------------------------------------------- */
/*  DOM helpers                                                               */
/* -------------------------------------------------------------------------- */

/*
 * The DOM is the source of truth for items. There is no registry and no
 * "highlighted" state: the highlighted item is simply the focused one, so
 * moving through a menu never re-renders it.
 */
const CONTENT_SELECTOR = "[data-dropdown-content]";
const ITEM_SELECTOR = "[data-dropdown-item]:not([data-disabled])";

/** Enabled items owned by `content`, in DOM order, excluding nested menus. */
function getItems(content: HTMLElement | null): HTMLElement[] {
    if (!content) return [];

    return Array.from(content.querySelectorAll<HTMLElement>(ITEM_SELECTOR)).filter(
        (item) => item.closest(CONTENT_SELECTOR) === content,
    );
}

function focusItem(item: HTMLElement | undefined): void {
    if (!item) return;
    item.focus({ preventScroll: true });
    item.scrollIntoView({ block: "nearest" });
}

/* -------------------------------------------------------------------------- */
/*  Context                                                                   */
/* -------------------------------------------------------------------------- */

export type DropdownRole = "menu" | "listbox" | "dialog";

type FocusTarget = "content" | "first" | "last" | "none";

interface DropdownContextValue {
    isOpen: boolean;
    role: DropdownRole;
    disabled: boolean;

    /** True for a <Dropdown> nested inside another menu's <Dropdown.Content>. */
    isSub: boolean;
    triggerId: string;
    contentId: string;
    triggerRef: RefObject<HTMLElement | null>;
    contentRef: RefObject<HTMLDivElement | null>;

    /** The parent menu's content, for a submenu. `null` otherwise. */
    parentContentRef: RefObject<HTMLDivElement | null> | null;

    /** Where focus goes when the content opens. Read once, then reset. */
    focusOnOpenRef: RefObject<FocusTarget>;

    /** Return focus to the trigger after hiding. Read once, then reset. */
    restoreFocusRef: RefObject<boolean>;

    open: (focus?: FocusTarget) => void;

    /** Close, and put focus back on the trigger if it was inside the content. */
    close: () => void;

    /** Close this menu and every menu it is nested in. Used when an item is chosen. */
    closeAll: () => void;

    /** Close without touching focus (outside clicks, anchor scrolled away). */
    dismiss: () => void;
}

const DropdownContext = createContext<DropdownContextValue | null>(null);

/** Read and control the nearest <Dropdown> from anywhere inside it. */
export function useDropdown(): DropdownContextValue {
    const value = use(DropdownContext);

    if (!value) {
        throw new Error("Dropdown parts must be rendered inside <Dropdown>.");
    }

    return value;
}

/* -------------------------------------------------------------------------- */
/*  Dropdown (root)                                                           */
/* -------------------------------------------------------------------------- */

export interface DropdownProps {
    children: ReactNode;

    /** Controlled open state. */
    open?: boolean;

    /** Initial open state when uncontrolled. @default false */
    defaultOpen?: boolean;

    /** Called whenever it opens or closes. */
    onOpenChange?: (open: boolean) => void;

    /** Prevent opening. @default false */
    disabled?: boolean;

    /**
     * What the popup is. Sets the ARIA roles and decides whether arrow-key
     * navigation applies: `"dialog"` is for free-form content with its own tab
     * order.
     *
     * @default "menu"
     */
    role?: DropdownRole;
}

/**
 * A popup anchored to a trigger. It renders in the browser's top layer via the
 * Popover API, in place, with no portal and no z-index. Anything shown *after*
 * it (a nested <Dropdown>, a tooltip popover, a modal <Dialog>/<Drawer>)
 * stacks above it automatically, and it keeps working inside a modal
 * <dialog>, where a portaled menu would be inert.
 *
 * @example
 * <Dropdown>
 *     <Dropdown.Trigger>Account</Dropdown.Trigger>
 *     <Dropdown.Content>
 *         <Dropdown.Label>Signed in as ada@example.com</Dropdown.Label>
 *         <Dropdown.Item onSelect={openProfile}>Profile</Dropdown.Item>
 *         <Dropdown.Separator />
 *         <Dropdown.Item onSelect={signOut}>Sign out</Dropdown.Item>
 *     </Dropdown.Content>
 * </Dropdown>
 *
 * @example
 * // Submenu: nest a <Dropdown> inside the content and use SubTrigger
 * <Dropdown.Content>
 *     <Dropdown.Item>Open</Dropdown.Item>
 *     <Dropdown>
 *         <Dropdown.SubTrigger>Share</Dropdown.SubTrigger>
 *         <Dropdown.Content>
 *             <Dropdown.Item>Email</Dropdown.Item>
 *         </Dropdown.Content>
 *     </Dropdown>
 * </Dropdown.Content>
 */
function Dropdown({
    children,
    open: controlledOpen,
    defaultOpen = false,
    onOpenChange,
    disabled = false,
    role = "menu",
}: DropdownProps) {
    const triggerId = useId();
    const contentId = useId();

    // A <Dropdown> rendered inside a menu's content is a submenu. Inside a
    // free-form `role="dialog"` content it is just an independent dropdown.
    const parent = use(DropdownContext);
    const isSub = parent !== null && parent.role === "menu";

    const triggerRef = useRef<HTMLElement | null>(null);
    const contentRef = useRef<HTMLDivElement | null>(null);
    const focusOnOpenRef = useRef<FocusTarget>("content");
    const restoreFocusRef = useRef(false);

    const [isOpen, setOpen] = useControllableState({
        value: controlledOpen,
        defaultValue: defaultOpen,
        onChange: onOpenChange,
    });

    const open = useCallback(
        (focus: FocusTarget = "content") => {
            if (disabled) return;
            focusOnOpenRef.current = focus;
            restoreFocusRef.current = false;
            setOpen(true);
        },
        [disabled, setOpen],
    );

    const close = useCallback(() => {
        restoreFocusRef.current =
            contentRef.current?.contains(document.activeElement) ?? false;
        setOpen(false);
    }, [setOpen]);

    const dismiss = useCallback(() => {
        restoreFocusRef.current = false;
        setOpen(false);
    }, [setOpen]);

    const closeAll = useCallback(() => {
        close();
        if (isSub) parent?.closeAll();
    }, [close, isSub, parent]);

    // Light dismiss. The trigger is excluded so its own click can toggle
    // without immediately re-opening. A nested <Dropdown> or anything else
    // rendered inside the content is part of its DOM subtree: that's "inside".
    useOutsidePress(
        isOpen,
        () => [triggerRef.current, contentRef.current],
        dismiss,
    );

    const value = useMemo<DropdownContextValue>(
        () => ({
            isOpen,
            role,
            disabled,
            isSub,
            triggerId,
            contentId,
            triggerRef,
            contentRef,
            parentContentRef: isSub ? (parent?.contentRef ?? null) : null,
            focusOnOpenRef,
            restoreFocusRef,
            open,
            close,
            closeAll,
            dismiss,
        }),
        [
            isOpen,
            role,
            disabled,
            isSub,
            parent,
            triggerId,
            contentId,
            open,
            close,
            closeAll,
            dismiss,
        ],
    );

    return <DropdownContext value={value}>{children}</DropdownContext>;
}

Dropdown.displayName = "Dropdown";

/* -------------------------------------------------------------------------- */
/*  Trigger                                                                   */
/* -------------------------------------------------------------------------- */

export interface DropdownTriggerProps
    extends Omit<ComponentProps<"button">, "id"> {
    /** Render your own element (e.g. your <Button>) instead of a <button>. */
    asChild?: boolean;
}

/**
 * The element that opens the dropdown. Click toggles; ArrowDown/ArrowUp open
 * it and focus the first/last item; Escape closes it.
 */
function DropdownTrigger({
    asChild = false,
    disabled,
    onClick,
    onKeyDown,
    ref,
    children,
    ...props
}: DropdownTriggerProps) {
    const ctx = useDropdown();
    const blocked = disabled ?? ctx.disabled;

    const setRef = useMemo(
        () => mergeRefs<HTMLElement>(ctx.triggerRef, ref as Ref<HTMLElement>),
        [ctx.triggerRef, ref],
    );

    const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (event.defaultPrevented || blocked) return;

        if (ctx.isOpen) {
            ctx.close();
        } else {
            // `detail` is 0 for a keyboard-initiated click: land on the first item.
            ctx.open(event.detail === 0 ? "first" : "content");
        }
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
        onKeyDown?.(event);
        if (event.defaultPrevented || blocked) return;

        if (event.key === "Escape" && ctx.isOpen) {
            event.preventDefault();
            ctx.close();
            return;
        }

        if (ctx.role === "dialog") return;

        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const edge = event.key === "ArrowDown" ? "first" : "last";

            if (ctx.isOpen) {
                const items = getItems(ctx.contentRef.current);
                focusItem(edge === "first" ? items[0] : items.at(-1));
            } else {
                ctx.open(edge);
            }
        }
    };

    const triggerProps = {
        id: ctx.triggerId,
        "aria-haspopup": ctx.role,
        "aria-expanded": ctx.isOpen,
        "aria-controls": ctx.isOpen ? ctx.contentId : undefined,
        "data-state": ctx.isOpen ? "open" : "closed",
        "data-disabled": blocked || undefined,
        onClick: handleClick,
        onKeyDown: handleKeyDown,
    };

    if (asChild) {
        return (
            <Slot data-slot="dropdown-trigger" {...props} {...triggerProps} ref={setRef}>
                {children}
            </Slot>
        );
    }

    return (
        <button
            data-slot="dropdown-trigger"
            {...props}
            {...triggerProps}
            ref={setRef}
            type="button"
            disabled={blocked}
        >
            {children}
        </button>
    );
}

DropdownTrigger.displayName = "Dropdown.Trigger";

/* -------------------------------------------------------------------------- */
/*  Content                                                                   */
/* -------------------------------------------------------------------------- */

export interface DropdownContentProps
    extends Omit<ComponentProps<"div">, "role" | "popover" | "id"> {
    /** Side of the trigger to open on. Flips automatically if it doesn't fit. @default "bottom" ("right" for a submenu) */
    side?: Side;

    /** Alignment along the trigger's edge. @default "start" */
    align?: Align;

    /**
     * Gap between trigger and content, in px. For a submenu, the gap to the
     * parent menu's edge (not to the row, which sits inside the parent's padding).
     *
     * @default 8 (0 for a submenu: flush against the parent)
     */
    sideOffset?: number;

    /** Minimum distance kept from the viewport edges, in px. @default 8 */
    collisionPadding?: number;

    /**
     * Make the content exactly as wide as its trigger (select-style). For a
     * submenu, the trigger is the submenu's own row.
     *
     * Set `false` to size it to its content instead.
     *
     * A width class on `className` (e.g. `w-48`) always wins over this.
     *
     * @default true
     */
    matchTriggerWidth?: boolean;
}

const TYPEAHEAD_RESET_MS = 500;

/**
 * The popup. Items are only mounted while it is open.
 *
 * Keyboard (menu and listbox): ArrowUp/ArrowDown move (wrapping), Home/End
 * jump, typing jumps to a matching item, Enter/Space select, Escape closes
 * and returns focus to the trigger, Tab closes.
 *
 * Unstyled, apart from what placing it needs. Style hooks: `data-slot` (`dropdown-trigger`, `dropdown-content`,
 * `dropdown-item`, `dropdown-sub-trigger`, `dropdown-sub-chevron`, `dropdown-checkbox-item`, `dropdown-radio-group`,
 * `dropdown-radio-item`, `dropdown-group`, `dropdown-label`, `dropdown-separator`, `dropdown-close`; a checkbox,
 * radio or sub-menu item also carries `dropdown-item`, so select with `~=`), `data-state="open|closed"`,
 * `data-side="top|bottom|left|right"`, `data-match-trigger-width` (while the content is as wide as its trigger),
 * and the CSS variables `--anchor-width`, `--available-height`, `--available-width`. The content never grows past the
 * space available; set `--content-max-height` on it to cap it lower (a `max-h-*` class replaces the limit).
 */
function DropdownContent({
    side,
    align = "start",
    sideOffset,
    collisionPadding = 8,
    matchTriggerWidth = true,
    className,
    children,
    onKeyDown,
    onPointerLeave,
    onBlur,
    ref,
    ...props
}: DropdownContentProps) {
    const {
        isOpen,
        role,
        isSub,
        triggerId,
        contentId,
        triggerRef,
        contentRef,
        parentContentRef,
        focusOnOpenRef,
        restoreFocusRef,
        close,
        closeAll,
        dismiss,
    } = useDropdown();

    const typeahead = useRef({ text: "", timer: 0 });

    const setRef = useMemo(
        () => mergeRefs<HTMLDivElement>(contentRef, ref),
        [contentRef, ref],
    );

    /*
     * Layout effects run in order and before paint: show → position → focus.
     * The user never sees the popup at an unpositioned spot.
     */

    // 1. Mirror React state onto the Popover API.
    usePopoverVisibility(contentRef, isOpen, () => {
        if (restoreFocusRef.current) {
            triggerRef.current?.focus({ preventScroll: true });
        }
        restoreFocusRef.current = false;
    });

    // 2. Place it next to the trigger.
    useAnchoredPosition(triggerRef, contentRef, {
        enabled: isOpen,
        side: side ?? (isSub ? "right" : "bottom"),
        align,
        // A submenu sits flush against its parent: no gap, no overlap.
        sideOffset: sideOffset ?? (isSub ? 0 : 8),
        collisionPadding,
        edgeRef: parentContentRef ?? undefined,
        alignContent: isSub,
        onAnchorHidden: dismiss,
    });

    // 3. Move focus in.
    useLayoutEffect(() => {
        if (!isOpen) return;

        const content = contentRef.current;
        if (!content) return;

        const target = focusOnOpenRef.current;
        focusOnOpenRef.current = "content";

        // Opened by hovering a submenu trigger: focus stays where it is.
        if (target === "none") return;

        if (role === "dialog") {
            content.focus({ preventScroll: true });
            return;
        }

        const items = getItems(content);

        // A listbox opens on its selected option, like a native <select>.
        if (role === "listbox" && target !== "last") {
            const selected = items.find(
                (item) => item.getAttribute("aria-selected") === "true",
            );
            if (selected) {
                focusItem(selected);
                return;
            }
        }

        if (target === "content") {
            content.focus({ preventScroll: true });
            return;
        }

        focusItem(target === "first" ? items[0] : items.at(-1));
    }, [isOpen, role, contentRef, focusOnOpenRef]);

    useEffect(() => {
        const state = typeahead.current;
        return () => window.clearTimeout(state.timer);
    }, []);

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        onKeyDown?.(event);
        if (event.defaultPrevented) return;

        const content = event.currentTarget;

        // Keys from a nested menu bubble through this one. Not ours.
        if ((event.target as Element).closest(CONTENT_SELECTOR) !== content) return;

        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            close();
            return;
        }

        if (role === "dialog") return;

        if (event.key === "Tab") {
            event.preventDefault();
            closeAll();
            return;
        }

        if (isSub && event.key === "ArrowLeft") {
            event.preventDefault();
            close();
            return;
        }

        const items = getItems(content);
        if (items.length === 0) return;

        const current = items.indexOf(document.activeElement as HTMLElement);

        switch (event.key) {
            case "ArrowDown":
                event.preventDefault();
                focusItem(items[(current + 1) % items.length]);
                return;

            case "ArrowUp":
                event.preventDefault();
                focusItem(items[current <= 0 ? items.length - 1 : current - 1]);
                return;

            case "Home":
                event.preventDefault();
                focusItem(items[0]);
                return;

            case "End":
                event.preventDefault();
                focusItem(items.at(-1));
                return;
        }

        const state = typeahead.current;
        const isTyping = state.text !== "";

        if ((event.key === "Enter" || (event.key === " " && !isTyping))) {
            const item = (event.target as Element).closest<HTMLElement>(
                "[data-dropdown-item]",
            );
            if (item) {
                event.preventDefault();
                item.click();
            }
            return;
        }

        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
            window.clearTimeout(state.timer);
            state.text += event.key.toLowerCase();
            state.timer = window.setTimeout(() => {
                state.text = "";
            }, TYPEAHEAD_RESET_MS);

            // Search after the current item first so repeated letters cycle.
            const ordered = [...items.slice(current + 1), ...items.slice(0, current + 1)];
            const match = ordered.find((item) =>
                item.textContent?.trim().toLowerCase().startsWith(state.text),
            );
            focusItem(match);
        }
    };

    return (
        <div
            data-slot="dropdown-content"
            {...props}
            ref={setRef}
            id={contentId}
            role={role}
            aria-labelledby={triggerId}
            popover="manual"
            tabIndex={-1}
            data-dropdown-content=""
            data-state={isOpen ? "open" : "closed"}
            data-match-trigger-width={matchTriggerWidth || undefined}
            onKeyDown={handleKeyDown}
            onPointerLeave={(event) => {
                onPointerLeave?.(event);
                // Clear the hover highlight when the pointer leaves the menu.
                // Only this menu's own items: a focused submenu item stays.
                const active = document.activeElement;
                if (
                    active?.hasAttribute("data-dropdown-item") &&
                    active.closest(CONTENT_SELECTOR) === event.currentTarget
                ) {
                    event.currentTarget.focus({ preventScroll: true });
                }
            }}
            onBlur={(event) => {
                onBlur?.(event);
                if (!isSub) return;

                // Focus moved to another item of the parent menu: close.
                // `null` is the window losing focus, which closes nothing.
                const next = event.relatedTarget as Node | null;
                if (!next) return;
                if (event.currentTarget.contains(next)) return;
                if (triggerRef.current?.contains(next)) return;

                dismiss();
            }}
            className={cn(
                // Reset the UA popover box (it centres itself). Position is set by useAnchoredPosition.
                "m-0 inset-auto",
                matchTriggerWidth && "w-(--anchor-width)",
                "max-h-[min(var(--content-max-height,100dvh),var(--available-height,100dvh))] max-w-[var(--available-width,100vw)]",
                "overflow-x-hidden overflow-y-auto overscroll-contain",
                className,
            )}
        >
            {isOpen && children}
        </div>
    );
}

DropdownContent.displayName = "Dropdown.Content";

/* -------------------------------------------------------------------------- */
/*  Item                                                                      */
/* -------------------------------------------------------------------------- */

export interface DropdownItemProps
    extends Omit<ComponentProps<"div">, "onSelect"> {
    /** Skip in keyboard navigation and ignore clicks. @default false */
    disabled?: boolean;

    /**
     * Runs when the item is chosen by click, Enter, or Space. Call
     * `event.preventDefault()` to keep the dropdown open.
     */
    onSelect?: (event: MouseEvent<HTMLElement>) => void;

    /** Render your own element (e.g. a <Link>) instead of a <div>. */
    asChild?: boolean;
}

// A disabled item takes no pointer at all: a link inside it (`asChild`) can't be followed either.
const ITEM_CLASSES = "data-disabled:pointer-events-none";

/**
 * One choice. Closes the dropdown when selected. The hovered or
 * keyboard-focused item is the focused element, so style it with `:focus` (`focus:`).
 *
 * @example
 * <Dropdown.Item onSelect={rename}>Rename</Dropdown.Item>
 * <Dropdown.Item asChild><Link href="/settings">Settings</Link></Dropdown.Item>
 */
function DropdownItem({
    disabled = false,
    onSelect,
    asChild = false,
    className,
    onClick,
    onPointerMove,
    role,
    ref,
    children,
    ...props
}: DropdownItemProps) {
    const ctx = useDropdown();

    const itemProps = {
        "data-slot": "dropdown-item",
        ...props,
        role: role ?? (ctx.role === "listbox" ? "option" : "menuitem"),
        tabIndex: -1,
        "data-dropdown-item": "",
        "data-disabled": disabled || undefined,
        "aria-disabled": disabled || undefined,
        onClick: (event: MouseEvent<HTMLDivElement>) => {
            onClick?.(event);
            if (event.defaultPrevented || disabled) return;

            onSelect?.(event);
            if (!event.defaultPrevented) ctx.closeAll();
        },
        onPointerMove: (event: PointerEvent<HTMLDivElement>) => {
            onPointerMove?.(event);
            if (!disabled && document.activeElement !== event.currentTarget) {
                event.currentTarget.focus({ preventScroll: true });
            }
        },
        className: cn(ITEM_CLASSES, className),
    };

    if (asChild) {
        return (
            <Slot {...itemProps} ref={ref as Ref<HTMLElement>}>
                {children}
            </Slot>
        );
    }

    return (
        <div {...itemProps} ref={ref}>
            {children}
        </div>
    );
}

DropdownItem.displayName = "Dropdown.Item";

/* -------------------------------------------------------------------------- */
/*  SubTrigger                                                                */
/* -------------------------------------------------------------------------- */

export interface DropdownSubTriggerProps
    extends Omit<ComponentProps<"div">, "id" | "onSelect"> {
    /** Prevent the submenu from opening. @default false */
    disabled?: boolean;

    /** Replaces the › arrow. Pass `null` to hide it. */
    chevron?: ReactNode;
}

/**
 * The item that opens a submenu. Render it as the first child of a
 * <Dropdown> that is nested inside another menu's <Dropdown.Content>.
 *
 * Opens on hover, click, Enter, Space, or ArrowRight. ArrowLeft or Escape
 * closes the submenu and returns to this item. Choosing any item inside it
 * closes the whole menu. It is a normal item of the parent menu, so arrow
 * keys and typeahead reach it.
 *
 * @example
 * <Dropdown>
 *     <Dropdown.SubTrigger>Share</Dropdown.SubTrigger>
 *     <Dropdown.Content>
 *         <Dropdown.Item>Email</Dropdown.Item>
 *     </Dropdown.Content>
 * </Dropdown>
 */
function DropdownSubTrigger({
    disabled,
    chevron,
    className,
    children,
    onClick,
    onKeyDown,
    onPointerEnter,
    onPointerMove,
    onBlur,
    ref,
    ...props
}: DropdownSubTriggerProps) {
    const ctx = useDropdown();
    const blocked = disabled ?? ctx.disabled;

    const setRef = useMemo(
        () => mergeRefs<HTMLElement>(ctx.triggerRef, ref as Ref<HTMLElement>),
        [ctx.triggerRef, ref],
    );

    if (!ctx.isSub) {
        throw new Error(
            "<Dropdown.SubTrigger> must be used in a <Dropdown> nested inside another <Dropdown.Content>.",
        );
    }

    const focusFirst = () => focusItem(getItems(ctx.contentRef.current)[0]);

    return (
        <div
            data-slot="dropdown-item dropdown-sub-trigger"
            {...props}
            ref={setRef as Ref<HTMLDivElement>}
            id={ctx.triggerId}
            role="menuitem"
            tabIndex={-1}
            aria-haspopup="menu"
            aria-expanded={ctx.isOpen}
            aria-controls={ctx.isOpen ? ctx.contentId : undefined}
            aria-disabled={blocked || undefined}
            data-dropdown-item=""
            data-state={ctx.isOpen ? "open" : "closed"}
            data-disabled={blocked || undefined}
            onPointerEnter={(event) => {
                onPointerEnter?.(event);
                if (!blocked && !ctx.isOpen) ctx.open("none");
            }}
            onPointerMove={(event) => {
                onPointerMove?.(event);
                if (!blocked && document.activeElement !== event.currentTarget) {
                    event.currentTarget.focus({ preventScroll: true });
                }
            }}
            onClick={(event) => {
                onClick?.(event);
                if (event.defaultPrevented || blocked) return;

                // `detail` is 0 for keyboard activation: move into the submenu.
                const fromKeyboard = event.detail === 0;
                if (ctx.isOpen) {
                    if (fromKeyboard) focusFirst();
                } else {
                    ctx.open(fromKeyboard ? "first" : "none");
                }
            }}
            onKeyDown={(event) => {
                onKeyDown?.(event);
                if (event.defaultPrevented || blocked) return;

                if (event.key === "ArrowRight") {
                    event.preventDefault();
                    if (ctx.isOpen) focusFirst();
                    else ctx.open("first");
                    return;
                }

                // Escape closes just this submenu, not the whole tree.
                if (event.key === "Escape" && ctx.isOpen) {
                    event.preventDefault();
                    event.stopPropagation();
                    ctx.close();
                }
            }}
            onBlur={(event) => {
                onBlur?.(event);
                if (!ctx.isOpen) return;

                // Focus went to a sibling item: a hover-opened submenu closes.
                // Focus going *into* the submenu keeps it open.
                const next = event.relatedTarget as Node | null;
                if (!next) return;
                if (ctx.contentRef.current?.contains(next)) return;

                ctx.dismiss();
            }}
            className={cn(ITEM_CLASSES, className)}
        >
            {children}
            {chevron !== null && (
                <span data-slot="dropdown-sub-chevron" aria-hidden="true">
                    {chevron ?? (
                        <svg
                            data-slot="dropdown-sub-chevron-icon"
                            viewBox="0 0 20 20"
                            width="1em"
                            height="1em"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <path d="M7 5l5 5-5 5" />
                        </svg>
                    )}
                </span>
            )}
        </div>
    );
}

DropdownSubTrigger.displayName = "Dropdown.SubTrigger";

/* -------------------------------------------------------------------------- */
/*  Checkbox / Radio                                                          */
/* -------------------------------------------------------------------------- */

export interface DropdownCheckboxItemProps extends DropdownItemProps {
    checked?: boolean;
    defaultChecked?: boolean;
    onCheckedChange?: (checked: boolean) => void;
}

/** A toggle item. Stays open after selection so several can be changed. */
function DropdownCheckboxItem({
    checked: controlledChecked,
    defaultChecked = false,
    onCheckedChange,
    onSelect,
    ...props
}: DropdownCheckboxItemProps) {
    const [checked, setChecked] = useControllableState({
        value: controlledChecked,
        defaultValue: defaultChecked,
        onChange: onCheckedChange,
    });

    return (
        <DropdownItem
            data-slot="dropdown-item dropdown-checkbox-item"
            {...props}
            role="menuitemcheckbox"
            aria-checked={checked}
            data-state={checked ? "checked" : "unchecked"}
            onSelect={(event) => {
                onSelect?.(event);
                event.preventDefault();
                setChecked(!checked);
            }}
        />
    );
}

DropdownCheckboxItem.displayName = "Dropdown.CheckboxItem";

interface RadioContextValue {
    value: string | null;
    change: (value: string) => void;
}

const RadioContext = createContext<RadioContextValue | null>(null);

export interface DropdownRadioGroupProps
    extends Omit<ComponentProps<"div">, "defaultValue" | "onChange"> {
    value?: string | null;
    defaultValue?: string | null;
    onValueChange?: (value: string) => void;
}

/** Groups <Dropdown.RadioItem>s so exactly one is selected. */
function DropdownRadioGroup({
    value: controlledValue,
    defaultValue = null,
    onValueChange,
    children,
    ...props
}: DropdownRadioGroupProps) {
    const [value, setValue] = useControllableState<string | null>({
        value: controlledValue,
        defaultValue,
        onChange: (next) => {
            if (next !== null) onValueChange?.(next);
        },
    });

    const context = useMemo(() => ({ value, change: setValue }), [value, setValue]);

    return (
        <RadioContext value={context}>
            <div data-slot="dropdown-radio-group" {...props} role="group">
                {children}
            </div>
        </RadioContext>
    );
}

DropdownRadioGroup.displayName = "Dropdown.RadioGroup";

export interface DropdownRadioItemProps extends DropdownItemProps {
    value: string;
}

/** One option inside a <Dropdown.RadioGroup>. Closes the dropdown when chosen. */
function DropdownRadioItem({ value, onSelect, ...props }: DropdownRadioItemProps) {
    const radio = use(RadioContext);

    if (!radio) {
        throw new Error("<Dropdown.RadioItem> must be inside <Dropdown.RadioGroup>.");
    }

    return (
        <DropdownItem
            data-slot="dropdown-item dropdown-radio-item"
            {...props}
            role="menuitemradio"
            aria-checked={radio.value === value}
            data-state={radio.value === value ? "checked" : "unchecked"}
            onSelect={(event) => {
                onSelect?.(event);
                radio.change(value);
            }}
        />
    );
}

DropdownRadioItem.displayName = "Dropdown.RadioItem";

/* -------------------------------------------------------------------------- */
/*  Structure: Group, Label, Separator, Close                                 */
/* -------------------------------------------------------------------------- */

export interface DropdownLabelProps extends ComponentProps<"div"> {}

/** A non-interactive heading inside the content. */
function DropdownLabel(props: DropdownLabelProps) {
    return <div data-slot="dropdown-label" {...props} />;
}

DropdownLabel.displayName = "Dropdown.Label";

export interface DropdownGroupProps extends ComponentProps<"div"> {
    /** Optional heading, linked to the group for screen readers. */
    label?: ReactNode;
    labelClassName?: string;
}

/** Groups related items, optionally under a heading. */
function DropdownGroup({
    label,
    labelClassName,
    children,
    ...props
}: DropdownGroupProps) {
    const labelId = useId();

    return (
        <div data-slot="dropdown-group" {...props} role="group" aria-labelledby={label ? labelId : undefined}>
            {label && (
                <div data-slot="dropdown-label" id={labelId} className={labelClassName}>
                    {label}
                </div>
            )}
            {children}
        </div>
    );
}

DropdownGroup.displayName = "Dropdown.Group";

export interface DropdownSeparatorProps extends ComponentProps<"div"> {}

function DropdownSeparator(props: DropdownSeparatorProps) {
    return <div data-slot="dropdown-separator" {...props} role="separator" />;
}

DropdownSeparator.displayName = "Dropdown.Separator";

export interface DropdownCloseProps extends ComponentProps<"button"> {
    asChild?: boolean;
}

/** Closes the dropdown when clicked. Handy in `role="dialog"` content. */
function DropdownClose({
    asChild = false,
    onClick,
    children,
    ...props
}: DropdownCloseProps) {
    const { close } = useDropdown();

    const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
        onClick?.(event);
        if (!event.defaultPrevented) close();
    };

    if (asChild) {
        return (
            <Slot data-slot="dropdown-close" {...props} onClick={handleClick}>
                {children}
            </Slot>
        );
    }

    return (
        <button data-slot="dropdown-close" {...props} type="button" onClick={handleClick}>
            {children}
        </button>
    );
}

DropdownClose.displayName = "Dropdown.Close";

/* -------------------------------------------------------------------------- */
/*  Compound export                                                           */
/* -------------------------------------------------------------------------- */

Dropdown.Trigger = DropdownTrigger;
Dropdown.Content = DropdownContent;
Dropdown.Item = DropdownItem;
Dropdown.SubTrigger = DropdownSubTrigger;
Dropdown.CheckboxItem = DropdownCheckboxItem;
Dropdown.RadioGroup = DropdownRadioGroup;
Dropdown.RadioItem = DropdownRadioItem;
Dropdown.Group = DropdownGroup;
Dropdown.Label = DropdownLabel;
Dropdown.Separator = DropdownSeparator;
Dropdown.Close = DropdownClose;

export {
    Dropdown,
    DropdownTrigger,
    DropdownContent,
    DropdownItem,
    DropdownSubTrigger,
    DropdownCheckboxItem,
    DropdownRadioGroup,
    DropdownRadioItem,
    DropdownGroup,
    DropdownLabel,
    DropdownSeparator,
    DropdownClose,
};
