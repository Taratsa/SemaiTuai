import type { EpubReport } from "@semai-tuai/shared";
import { validate } from "epubcheck-standalone";
import { formatConsoleReport } from "epubcheck-standalone/formatters";
import { memory } from "epubcheck-standalone/plugins";
import { workerConfig } from "./config";

export interface EpubValidation {
  valid: boolean;
  details: EpubReport;
  /** EPUBCheck's own console report, as the official CLI would print it. */
  report: string;
  /** Fatal and error messages only, for a short failure reason. */
  problems: string;
}

/** Loads the EPUBCheck engine (about 14s cold) so the first real build does not pay for it. */
export async function warmEpubValidator(): Promise<void> {
  await validate(memory(new Uint8Array(0)), { name: "warmup.epub" });
}

/** Runs the official EPUBCheck engine (compiled to JavaScript) on in-memory bytes. */
export async function validateEpub(bytes: Uint8Array, filename: string): Promise<EpubValidation> {
  const result = await validate(memory(bytes), {
    name: filename,
    timeoutMs: workerConfig.toolTimeoutMs,
  });
  const problems = result.messages
    .filter((message) => message.severity === "FATAL" || message.severity === "ERROR")
    .slice(0, 8)
    .map((message) => `${message.id} ${message.path}: ${message.message}`)
    .join("\n");
  const details: EpubReport = {
    checker: /EPUB version ([\d.]+)/.exec(result.stdout)?.[1] ?? "3",
    messages: result.messages.slice(0, 500).map(({ id, severity, message, suggestion, path, line, column }) => ({
      id, severity, message, suggestion: suggestion ?? "", path: path ?? "", line, column,
    })),
  };
  return { valid: result.valid, details, report: formatConsoleReport(result, { filename }), problems };
}
