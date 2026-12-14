// @docs-page
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Joins class names, then resolves conflicts between Tailwind classes: the
 * last one that sets a property wins. It is how every component lets a
 * `className` you pass replace the default that sets the same thing.
 *
 * Takes anything `clsx` does: strings, arrays, and objects whose keys are
 * classes and whose values say whether to include them. Falsy values are skipped.
 *
 * @example
 * cn("px-2 py-1", active && "bg-blue-500", { "opacity-50": disabled }, className);
 * cn("p-2", "p-4"); // "p-4"
 */
export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs));
}
