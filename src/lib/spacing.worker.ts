import { processText, type SpacingOptions, type SpacingResult } from "./spacing.ts";

export interface WorkerRequest {
  id: number;
  input: string;
  options: SpacingOptions;
}

export interface WorkerResponse {
  id: number;
  result: SpacingResult;
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, input, options } = event.data;
  const response: WorkerResponse = { id, result: processText(input, options) };
  self.postMessage(response);
};
