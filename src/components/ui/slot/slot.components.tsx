// @docs-page
"use client";

import {
    Children,
    cloneElement,
    isValidElement,
    useMemo,
    type HTMLAttributes,
    type ReactNode,
    type Ref,
} from "react";

import { cn } from "@/lib/tools/cn.tools";
import { mergeRefs } from "@/lib/tools/react/mergeRefs.tools.react";

type AnyProps = Record<string, unknown>;

function mergeProps(slotProps: AnyProps, childProps: AnyProps): AnyProps {
    const merged: AnyProps = { ...childProps };

    for (const key of Object.keys(slotProps)) {
        const slotValue = slotProps[key];
        const childValue = childProps[key];

        // A prop the slot leaves unset (`disabled={undefined}`) must not erase the child's own.
        if (slotValue === undefined) continue;

        // Run the child's own handler first, then ours.
        if (
            /^on[A-Z]/.test(key) &&
            typeof slotValue === "function" &&
            typeof childValue === "function"
        ) {
            merged[key] = (...args: unknown[]) => {
                childValue(...args);
                slotValue(...args);
            };
        } else if (key === "data-slot" && typeof slotValue === "string" && typeof childValue === "string") {
            // Both parts keep their identity: `data-slot="dropdown-trigger my-button"`, matched with `~=`.
            merged[key] = [...new Set(`${slotValue} ${childValue}`.split(/\s+/).filter(Boolean))].join(" ");
        } else {
            merged[key] = slotValue;
        }
    }

    // The child's explicit classes win over the slot's defaults.
    merged.className =
        cn(slotProps.className as string | undefined, childProps.className as string | undefined) || undefined;
    merged.style = {
        ...(slotProps.style as object | undefined),
        ...(childProps.style as object | undefined),
    };

    return merged;
}

export interface SlotProps extends HTMLAttributes<HTMLElement> {
    /** Exactly one React element. It receives all the props and the ref. */
    children: ReactNode;
    ref?: Ref<HTMLElement>;
}

/**
 * Renders its single child *as* the element, merging props, handlers, classes
 * and refs into it. This is what powers `asChild` props. A `data-slot` on both
 * is merged into a list of names, so the child keeps its own style hooks and gains
 * the parent's.
 *
 * @example
 * <Slot className="px-2" onClick={track}>
 *     <a href="/home">Home</a>   // → <a class="px-2" onClick=...>
 * </Slot>
 */
export function Slot({ children, ref, ...props }: SlotProps) {
    const child = Children.only(children);
    const valid = isValidElement<AnyProps & { ref?: Ref<HTMLElement> }>(child);
    const childRef = valid ? child.props.ref : undefined;

    const merged = useMemo(() => mergeRefs(ref, childRef), [ref, childRef]);

    if (!valid) {
        throw new Error("`asChild` requires exactly one React element as its child.");
    }

    return cloneElement(child, { ...mergeProps(props, child.props), ref: merged });
}

Slot.displayName = "Slot";
