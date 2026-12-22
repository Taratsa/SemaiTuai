export const collabConfig = {
  host: process.env.BIND_HOST ?? "127.0.0.1",
  port: Number(process.env.COLLAB_PORT ?? 3402),
  internalSecret: process.env.INTERNAL_SECRET ?? "",
  debounce: 1500,
  maxDebounce: 5000,
  maxPayloadBytes: 16 * 1024 * 1024,
};
