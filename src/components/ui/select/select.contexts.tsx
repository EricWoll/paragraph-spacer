"use client";

import { createContext, use, type MouseEvent } from "react";

export interface SelectOption {
    /** Unique within one <Select>. This is what `value` holds. */
    value: string;

    /** What the user sees, in the trigger and (by default) in the list. */
    label: string;

    /** Can't be chosen or reached with the keyboard. */
    disabled?: boolean;
}

/** `string` for a single select, `string[]` when `multiple`. */
export type SelectValue = string | string[];

/** The click an item was chosen with. Enter and Space arrive as clicks too. */
export type SelectEvent = MouseEvent<HTMLElement>;

export interface SelectContextValue {
    multiple: boolean;
    options: readonly SelectOption[];

    /** Current value: `string`, or `string[]` when `multiple`. */
    value: SelectValue;

    /** Selected values as an array, in both modes. Empty when nothing is selected. */
    selectedValues: readonly string[];

    /** Labels of the selected options, in the same order as `selectedValues`. */
    labels: readonly string[];

    isOpen: boolean;
    getOption: (value: string) => SelectOption | undefined;
    isSelected: (value: string) => boolean;

    /** Choose, or (when `multiple`) toggle, an option. Does nothing if it's disabled. */
    select: (value: string) => void;
}

export const SelectContext = createContext<SelectContextValue | null>(null);

/** Read the nearest <Select>'s state and actions from anywhere inside it. */
export function useSelect(): SelectContextValue {
    const context = use(SelectContext);

    if (!context) {
        throw new Error("Select parts must be rendered inside <Select>.");
    }

    return context;
}
