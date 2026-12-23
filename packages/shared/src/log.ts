/** Server-only: verbose logging, switched on with LOG_LEVEL=debug. */
export const debugEnabled = process.env.LOG_LEVEL === "debug";

export const debug: (...data: unknown[]) => void = debugEnabled ? console.debug : () => {};
