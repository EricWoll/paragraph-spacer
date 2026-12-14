// @docs-page
"use client";

import { useEffect, type ComponentProps, type CSSProperties } from "react";

import { cn } from "@/lib/tools/cn.tools";

const warned = new Set<string>();

function warnOnce(message: string) {
    if (process.env.NODE_ENV === "production" || warned.has(message)) return;

    warned.add(message);
    console.warn(message);
}

export interface ProgressProps
    extends Omit<ComponentProps<"div">, "role" | "children"> {
    /**
     * How much is done, from 0 to `max`. Out-of-range values are clamped.
     * Leave it out (or pass `null`) while you don't know yet: the bar then
     * pulses, and screen readers announce "busy" instead of a number.
     */
    value?: number | null;

    /** The value that means "finished". @default 100 */
    max?: number;

    /** Classes for the filled part (colour, rounding, transition). */
    indicatorClassName?: string;
}

/**
 * A progress bar. `className` styles the track, `indicatorClassName` the fill. Unstyled: give the track a height and
 * both a colour.
 *
 * Give it an accessible name with `aria-label` or `aria-labelledby`, and
 * `aria-valuetext` if "40" is not what a person should hear ("3 of 8 files").
 *
 * The fill is moved with `transform`, not by animating `width`, so updating it
 * many times a second doesn't trigger layout. It fills from the right in
 * right-to-left layouts.
 *
 * Style hooks: `data-slot` (`progress` for the track, `progress-indicator` for the fill) and
 * `data-state="indeterminate|loading|complete"` on the track (the fill has it while indeterminate). The fill's
 * `--offset` (percent short of full) is set inline.
 *
 * @example
 * <Progress value={42} aria-label="Upload" />
 *
 * @example
 * // 3 of 8 steps, rounded and green
 * <Progress
 *     value={3}
 *     max={8}
 *     aria-label="Setup"
 *     aria-valuetext="Step 3 of 8"
 *     className="h-3 rounded-full"
 *     indicatorClassName="bg-green-500"
 * />
 *
 * @example
 * // Waiting for the server to say how far along it is
 * <Progress aria-label="Importing" />
 */
function Progress({
    value,
    max = 100,
    indicatorClassName,
    className,
    style,
    ...props
}: ProgressProps) {
    const safeMax = Number.isFinite(max) && max > 0 ? max : 100;
    const indeterminate = value === null || value === undefined;

    // NaN (a 0/0 upstream) shows as empty rather than breaking the bar.
    const current = indeterminate
        ? 0
        : Math.min(Math.max(Number.isNaN(value) ? 0 : value, 0), safeMax);

    const percent = Math.round((current / safeMax) * 10000) / 100;

    const named = props["aria-label"] || props["aria-labelledby"];

    useEffect(() => {
        if (!named) {
            warnOnce(
                "<Progress> has no accessible name. Pass aria-label or aria-labelledby.",
            );
        }
    }, [named]);

    return (
        <div
            data-slot="progress"
            {...props}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={safeMax}
            aria-valuenow={indeterminate ? undefined : current}
            aria-busy={indeterminate || undefined}
            data-state={
                indeterminate
                    ? "indeterminate"
                    : current >= safeMax
                      ? "complete"
                      : "loading"
            }
            // The fill slides in from the side, so the track must clip it.
            className={cn("overflow-hidden", className)}
            style={style}
        >
            <div
                data-slot="progress-indicator"
                aria-hidden="true"
                // --offset is "how far the fill is short of full", in percent.
                style={{ "--offset": indeterminate ? 0 : percent - 100 } as CSSProperties}
                // As wide and as high as the track, moved sideways by --offset (the other way in right-to-left).
                className={cn(
                    "h-full w-full",
                    "translate-x-[calc(var(--offset)*1%)] rtl:translate-x-[calc(var(--offset)*-1%)]",
                    indicatorClassName,
                )}
                data-state={indeterminate ? "indeterminate" : undefined}
            />
        </div>
    );
}

Progress.displayName = "Progress";

export { Progress };

/** Drop-in for the old `import Progress from ...`. Prefer the named export. */
export default Progress;
