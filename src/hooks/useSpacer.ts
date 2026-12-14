import { useEffect, useMemo, useRef, useState } from "react";
import { processText, type SpacingOptions, type SpacingResult } from "@/lib/spacing";
import SpacingWorker from "@/lib/spacing.worker.ts?worker&inline";
import type { WorkerResponse } from "@/lib/spacing.worker";

/** Above this many characters the work moves to a Web Worker so typing never stutters. */
export const WORKER_THRESHOLD = 200_000;
const DEBOUNCE_MS = 150;

const EMPTY: SpacingResult = {
  output: "",
  input: { chars: 0, words: 0, lines: 0 },
  result: { chars: 0, words: 0, lines: 0 },
};

interface Job {
  input: string;
  options: SpacingOptions;
}

export interface SpacerState extends SpacingResult {
  /** A large text is still being processed in the background; `output` may be from an earlier version. */
  busy: boolean;
}

export function useSpacer(input: string, options: SpacingOptions): SpacerState {
  const large = input.length > WORKER_THRESHOLD;

  // Small texts: computed during render, nothing to wait for.
  const sync = useMemo(() => (large ? null : processText(input, options)), [large, input, options]);

  const [done, setDone] = useState<(Job & { result: SpacingResult }) | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const latestId = useRef(0);
  const job = useRef<Job>({ input, options });

  useEffect(
    () => () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!large) {
      latestId.current++; // drop any answer still on its way
      return;
    }

    const id = ++latestId.current;
    job.current = { input, options };

    const timer = window.setTimeout(() => {
      if (!workerRef.current) {
        try {
          const worker = new SpacingWorker();
          worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
            if (event.data.id === latestId.current) setDone({ ...job.current, result: event.data.result });
          };
          worker.onerror = () => {
            // Workers unavailable (some locked-down browsers): do the work here instead.
            worker.terminate();
            workerRef.current = null;
            setDone({ ...job.current, result: processText(job.current.input, job.current.options) });
          };
          workerRef.current = worker;
        } catch {
          workerRef.current = null;
        }
      }

      if (workerRef.current) workerRef.current.postMessage({ id, input, options });
      else setDone({ input, options, result: processText(input, options) });
    }, DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [large, input, options]);

  if (sync) return { ...sync, busy: false };

  // Derived, so the very first render of a large text is already "busy" (nothing stale gets copied).
  const busy = done === null || done.input !== input || done.options !== options;
  return { ...(done?.result ?? EMPTY), busy };
}
