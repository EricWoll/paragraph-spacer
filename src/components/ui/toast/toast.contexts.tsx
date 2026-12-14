"use client";

import { createContext, use, type ReactNode } from "react";

import type {
    ToastClassNames,
    ToastCloseReason,
    ToastPatch,
    ToastRecord,
    ToastStore,
    ToastType,
} from "@/components/ui/toast/toast.store";

/** Text the toaster says out loud or shows. Translate it here. */
export interface ToastLabels {
    /** Name of the notifications landmark. @default "Notifications" */
    region: string;

    /** The close button. @default "Close notification" */
    close: string;

    /** Read before a success toast. @default "Success" */
    success: string;

    /** @default "Error" */
    error: string;

    /** @default "Warning" */
    warning: string;

    /** @default "Information" */
    info: string;

    /** @default "Loading" */
    loading: string;

    /** Read after the title of a toast that fired several times. @default (n) => `Repeated ${n} times` */
    repeated: (count: number) => string;
}

export const DEFAULT_LABELS: ToastLabels = {
    region: "Notifications",
    close: "Close notification",
    success: "Success",
    error: "Error",
    warning: "Warning",
    info: "Information",
    loading: "Loading",
    repeated: (count) => `Repeated ${count} times`,
};

/* -------------------------------------------------------------------------- */
/*  Viewport: settings shared by every toast                                  */
/* -------------------------------------------------------------------------- */

export interface ToastViewportContextValue {
    store: ToastStore;
    labels: ToastLabels;
    icons: Partial<Record<ToastType, ReactNode>>;
    classNames: ToastClassNames | undefined;
    closeButton: boolean;
    progress: boolean;

    /** Say something to screen readers. */
    announce: (text: string, assertive: boolean) => void;
}

export const ToastViewportContext =
    createContext<ToastViewportContextValue | null>(null);

export function useToastViewport(): ToastViewportContextValue {
    const value = use(ToastViewportContext);

    if (!value) {
        throw new Error("Toast parts must be rendered inside a toast.");
    }

    return value;
}

/* -------------------------------------------------------------------------- */
/*  Item: the toast being drawn                                               */
/* -------------------------------------------------------------------------- */

export interface ToastItemContextValue {
    toast: ToastRecord;

    /** Close this toast. @default reason "user" */
    dismiss: (reason?: ToastCloseReason) => void;

    /** Change this toast in place (merges). */
    update: (patch: ToastPatch) => void;

    /** Class names from the Toaster and from this toast, merged. */
    classNames: ToastClassNames;
}

export const ToastItemContext = createContext<ToastItemContextValue | null>(null);

/**
 * The toast you are inside of: its data, and `dismiss()` / `update()` for
 * it. Use it in anything you render with `toast.custom()`.
 *
 * @example
 * function Undo() {
 *     const { toast, dismiss } = useToastItem();
 *     return <button onClick={() => { undo(toast.data); dismiss(); }}>Undo</button>;
 * }
 */
export function useToastItem(): ToastItemContextValue {
    const value = use(ToastItemContext);

    if (!value) {
        throw new Error("useToastItem must be used inside a toast.");
    }

    return value;
}
