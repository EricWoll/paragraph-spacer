// @docs-page
"use client";

import { useCallback, useMemo, type ReactNode } from "react";

import {
    Dropdown,
    type DropdownContentProps,
    type DropdownGroupProps,
    type DropdownItemProps,
    type DropdownLabelProps,
    type DropdownSeparatorProps,
    type DropdownTriggerProps,
} from "@/components/ui/dropdown/dropdown.components";
import { useControllableState } from "@/hooks/useControllableState.hooks";
import {
    SelectContext,
    useSelect,
    type SelectContextValue,
    type SelectEvent,
    type SelectOption,
    type SelectValue,
} from "@/components/ui/select/select.contexts";

export type { SelectEvent, SelectOption, SelectValue };

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

const warned = new Set<string>();

/** Dev-only, once per message: a render-time warning would otherwise repeat forever. */
function warnOnce(message: string): void {
    if (process.env.NODE_ENV === "production" || warned.has(message)) return;
    warned.add(message);
    console.warn(message);
}

function normalizeValue(
    value: SelectValue | undefined,
    multiple: boolean,
): SelectValue {
    if (multiple) {
        if (Array.isArray(value)) return value;
        return value ? [value] : [];
    }

    if (Array.isArray(value)) return value[0] ?? "";
    return value ?? "";
}

/* -------------------------------------------------------------------------- */
/*  Select (root)                                                             */
/* -------------------------------------------------------------------------- */

interface SelectBaseProps {
    children: ReactNode;

    /**
     * Every choice, with its label. This is the single source of truth: the
     * trigger shows labels from here even while the list is closed, and
     * `<Select.Content />` renders its items from it.
     *
     * Hoist it out of the component or memoize it; a new array each render
     * re-renders every part of the Select.
     */
    options: readonly SelectOption[];

    /** Prevent opening. @default false */
    disabled?: boolean;

    /** Controlled open state. */
    open?: boolean;

    /** Initial open state when uncontrolled. @default false */
    defaultOpen?: boolean;

    /** Called whenever the list opens or closes. */
    onOpenChange?: (open: boolean) => void;
}

interface SingleSelectProps extends SelectBaseProps {
    /** One choice at a time. @default false */
    multiple?: false;

    /** Controlled value (`""` for none). */
    value?: string;

    /** Initial value when uncontrolled. @default "" */
    defaultValue?: string;

    /** Called with the new value. Not called when the same option is chosen again. */
    onValueChange?: (value: string) => void;
}

interface MultipleSelectProps extends SelectBaseProps {
    /** Any number of choices; the list stays open while you pick. */
    multiple: true;

    /** Controlled values. */
    value?: string[];

    /** Initial values when uncontrolled. @default [] */
    defaultValue?: string[];

    /** Called with the full new array on every toggle. */
    onValueChange?: (value: string[]) => void;
}

export type SelectProps = SingleSelectProps | MultipleSelectProps;

/**
 * A listbox popup anchored to a trigger, built on <Dropdown>: it renders in
 * the browser's top layer, so it works inside a <Dialog> or <Drawer> with no
 * z-index or portal.
 *
 * `multiple` changes the types: `value` and `onValueChange` become arrays.
 *
 * @example
 * // The common case: no items to write out
 * <Select options={FRUITS} value={fruit} onValueChange={setFruit}>
 *     <Select.Trigger placeholder="Pick a fruit" />
 *     <Select.Content />
 * </Select>
 *
 * @example
 * // Several, uncontrolled
 * <Select multiple options={FRUITS} defaultValue={["apple"]}>
 *     <Select.Trigger />
 *     <Select.Content />
 * </Select>
 *
 * @example
 * // Groups and custom items: write the list yourself
 * <Select options={FRUITS}>
 *     <Select.Trigger />
 *     <Select.Content>
 *         <Select.Group label="Citrus">
 *             <Select.Item value="lemon" />
 *         </Select.Group>
 *     </Select.Content>
 * </Select>
 */
function Select(props: SelectProps) {
    const {
        children,
        options,
        multiple = false,
        disabled = false,
        open,
        defaultOpen = false,
        onOpenChange,
    } = props;

    const [isOpen, setOpen] = useControllableState({
        value: open,
        defaultValue: defaultOpen,
        onChange: onOpenChange,
    });

    const [value, setValue] = useControllableState<SelectValue>({
        value:
            props.value === undefined
                ? undefined
                : normalizeValue(props.value, multiple),
        defaultValue: normalizeValue(props.defaultValue, multiple),
        onChange: props.onValueChange as
            | ((value: SelectValue) => void)
            | undefined,
    });

    const optionMap = useMemo(() => {
        const map = new Map<string, SelectOption>();

        for (const option of options) {
            if (map.has(option.value)) {
                warnOnce(
                    `Select received duplicate option value "${option.value}". Option values must be unique.`,
                );
            }
            map.set(option.value, option);
        }

        return map;
    }, [options]);

    const selectedValues = useMemo<readonly string[]>(() => {
        if (multiple) return value as string[];
        return value ? [value as string] : [];
    }, [multiple, value]);

    const labels = useMemo(
        () => selectedValues.map((v) => optionMap.get(v)?.label ?? v),
        [optionMap, selectedValues],
    );

    const getOption = useCallback(
        (optionValue: string) => optionMap.get(optionValue),
        [optionMap],
    );

    // A Set, so each item's "am I selected?" is O(1) rather than a scan of the
    // selection: a multiple Select with many options and many chosen would
    // otherwise do options × selected comparisons on every render.
    const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues]);

    const isSelected = useCallback(
        (optionValue: string) => selectedSet.has(optionValue),
        [selectedSet],
    );

    const select = useCallback(
        (optionValue: string) => {
            if (optionMap.get(optionValue)?.disabled) return;

            if (multiple) {
                setValue(
                    selectedSet.has(optionValue)
                        ? selectedValues.filter((v) => v !== optionValue)
                        : [...selectedValues, optionValue],
                );
            } else {
                setValue(optionValue);
            }
        },
        [optionMap, multiple, selectedSet, selectedValues, setValue],
    );

    const context = useMemo<SelectContextValue>(
        () => ({
            multiple,
            options,
            value,
            selectedValues,
            labels,
            isOpen,
            getOption,
            isSelected,
            select,
        }),
        [
            multiple,
            options,
            value,
            selectedValues,
            labels,
            isOpen,
            getOption,
            isSelected,
            select,
        ],
    );

    return (
        <SelectContext value={context}>
            <Dropdown
                role="listbox"
                open={isOpen}
                onOpenChange={setOpen}
                disabled={disabled}
            >
                {children}
            </Dropdown>
        </SelectContext>
    );
}

Select.displayName = "Select";

/* -------------------------------------------------------------------------- */
/*  Trigger                                                                   */
/* -------------------------------------------------------------------------- */

export interface SelectTriggerRenderProps {
    value: SelectValue;
    selectedValues: readonly string[];
    labels: readonly string[];
    isOpen: boolean;
}

export interface SelectTriggerProps
    extends Omit<DropdownTriggerProps, "children"> {
    /**
     * Your own content, or a function that receives the current selection.
     * Leave it out for the default: the selected label(s), or the placeholder,
     * followed by a chevron.
     */
    children?: ReactNode | ((props: SelectTriggerRenderProps) => ReactNode);

    /** Shown while nothing is selected. Default trigger only. @default "Select…" */
    placeholder?: ReactNode;

    /** Replaces the chevron. Pass `null` to hide it. Default trigger only. */
    chevron?: ReactNode;
}

/**
 * The button that opens the list. With no children it shows the selected
 * label(s) (several are joined with ", ") or the placeholder. With children,
 * you own everything inside the button.
 *
 * Unstyled. Style hooks: `data-slot="select-trigger"` (it is also a `dropdown-trigger`), `data-placeholder` while
 * nothing is selected, `data-state="open|closed"`; in the default content `select-value` and `select-chevron`
 * (with `select-chevron-icon` for the default arrow).
 *
 * @example
 * <Select.Trigger placeholder="Pick a fruit" className="w-48 rounded border px-2 py-1" />
 *
 * @example
 * <Select.Trigger>
 *     {({ labels }) => <Chips items={labels} />}
 * </Select.Trigger>
 */
function SelectTrigger({
    children,
    placeholder = "Select…",
    chevron,
    ...props
}: SelectTriggerProps) {
    const { value, selectedValues, labels, isOpen } = useSelect();

    let content: ReactNode;

    if (typeof children === "function") {
        content = children({ value, selectedValues, labels, isOpen });
    } else if (children !== undefined) {
        content = children;
    } else {
        content = (
            <>
                <span data-slot="select-value">
                    {labels.length > 0 ? labels.join(", ") : placeholder}
                </span>
                {chevron !== null && (
                    <span data-slot="select-chevron" aria-hidden="true">
                        {chevron ?? (
                            <svg
                                data-slot="select-chevron-icon"
                                viewBox="0 0 20 20"
                                width="16"
                                height="16"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M5 8l5 5 5-5" />
                            </svg>
                        )}
                    </span>
                )}
            </>
        );
    }

    return (
        <Dropdown.Trigger
            data-slot="dropdown-trigger select-trigger"
            role="combobox"
            data-placeholder={labels.length === 0 || undefined}
            {...props}
        >
            {content}
        </Dropdown.Trigger>
    );
}

SelectTrigger.displayName = "Select.Trigger";

/* -------------------------------------------------------------------------- */
/*  Content                                                                   */
/* -------------------------------------------------------------------------- */

export type SelectContentProps = DropdownContentProps;

/**
 * The popup list. With no children it renders one <Select.Item> per option.
 * Pass children to add groups, labels and separators, or to customize items.
 *
 * It is exactly as wide as the trigger by default (`matchTriggerWidth`), and
 * accepts every <Dropdown.Content> prop: `side`, `align`, `className`, ...
 *
 * Style hook: `data-slot="select-content"` (it is also a `dropdown-content`).
 */
function SelectContent({ children, ...props }: SelectContentProps) {
    const { options, multiple } = useSelect();

    return (
        <Dropdown.Content
            data-slot="dropdown-content select-content"
            {...props}
            aria-multiselectable={multiple || undefined}
        >
            {children ??
                options.map((option) => (
                    <SelectItem key={option.value} value={option.value} />
                ))}
        </Dropdown.Content>
    );
}

SelectContent.displayName = "Select.Content";

/* -------------------------------------------------------------------------- */
/*  Item                                                                      */
/* -------------------------------------------------------------------------- */

export interface SelectItemProps
    extends Omit<
        DropdownItemProps,
        "onSelect" | "asChild" | "role" | "aria-selected" | "children"
    > {
    /** Must match one of the Select's `options`. */
    value: string;

    /** Defaults to the option's label. */
    children?: ReactNode;

    /**
     * Runs before the choice is applied. Call `event.preventDefault()` to
     * cancel the selection (the list then stays open).
     */
    onSelect?: (value: string, event: SelectEvent) => void;
}

/**
 * One choice. Style the selected one with `data-[selected=true]:`; the
 * keyboard-focused or hovered one with `focus:`. Style hook:
 * `data-slot="select-item"` (it is also a `dropdown-item`).
 *
 * `disabled` defaults to the option's own `disabled` flag.
 *
 * @example
 * <Select.Item value="apple" />
 * <Select.Item value="pear">Pear 🍐</Select.Item>
 */
function SelectItem({
    value,
    children,
    disabled: disabledProp,
    onSelect,
    ...props
}: SelectItemProps) {
    const { multiple, getOption, isSelected, select } = useSelect();

    const option = getOption(value);
    const selected = isSelected(value);

    if (!option) {
        warnOnce(
            `Select.Item value "${value}" is missing from the Select options prop.`,
        );
    }

    return (
        <Dropdown.Item
            data-slot="dropdown-item select-item"
            {...props}
            role="option"
            disabled={disabledProp ?? option?.disabled ?? false}
            aria-selected={selected}
            data-selected={selected}
            onSelect={(event) => {
                onSelect?.(value, event);
                if (event.defaultPrevented) return;

                select(value);

                // Dropdown.Item closes by default. A multiple Select stays open
                // so several options can be toggled in a row.
                if (multiple) event.preventDefault();
            }}
        >
            {children ?? option?.label ?? value}
        </Dropdown.Item>
    );
}

SelectItem.displayName = "Select.Item";

/* -------------------------------------------------------------------------- */
/*  Pass-throughs                                                             */
/* -------------------------------------------------------------------------- */

export type SelectGroupProps = DropdownGroupProps;
export type SelectSeparatorProps = DropdownSeparatorProps;
export type SelectLabelProps = DropdownLabelProps;

/** Groups items under an optional `label`. Style hook: `data-slot="select-group"`. */
function SelectGroup(props: SelectGroupProps) {
    return <Dropdown.Group data-slot="dropdown-group select-group" {...props} />;
}

SelectGroup.displayName = "Select.Group";

/** A line between items. Style hook: `data-slot="select-separator"`. */
function SelectSeparator(props: SelectSeparatorProps) {
    return <Dropdown.Separator data-slot="dropdown-separator select-separator" {...props} />;
}

SelectSeparator.displayName = "Select.Separator";

/** A non-interactive heading inside the list. Style hook: `data-slot="select-label"`. */
function SelectLabel(props: SelectLabelProps) {
    return <Dropdown.Label data-slot="dropdown-label select-label" {...props} />;
}

SelectLabel.displayName = "Select.Label";

/* -------------------------------------------------------------------------- */
/*  Compound export                                                           */
/* -------------------------------------------------------------------------- */

Select.Trigger = SelectTrigger;
Select.Content = SelectContent;
Select.Item = SelectItem;
Select.Group = SelectGroup;
Select.Separator = SelectSeparator;
Select.Label = SelectLabel;

export {
    Select,
    SelectTrigger,
    SelectContent,
    SelectItem,
    SelectGroup,
    SelectSeparator,
    SelectLabel,
    useSelect,
};
