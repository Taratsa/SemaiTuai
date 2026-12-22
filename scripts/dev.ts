interface ServiceSpec {
  name: string;
  color: string;
  cmd: string[];
}

interface Writable {
  write(chunk: string): unknown;
}

const services: ServiceSpec[] = [
  { name: "api", color: "\x1b[36m", cmd: ["bun", "--watch", "apps/api/src/index.ts"] },
  { name: "collab", color: "\x1b[35m", cmd: ["bun", "--watch", "apps/collab/src/index.ts"] },
  { name: "worker", color: "\x1b[33m", cmd: ["bun", "--watch", "apps/worker/src/index.ts"] },
  { name: "web", color: "\x1b[32m", cmd: ["bun", "run", "--cwd", "apps/web", "dev"] },
];

async function pipeLines(
  stream: ReadableStream<Uint8Array>,
  name: string,
  color: string,
  target: Writable,
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) target.write(`${color}[${name}]\x1b[0m ${line}\n`);
    }
    if (buffer) target.write(`${color}[${name}]\x1b[0m ${buffer}\n`);
  } catch {
    // Stream closed during shutdown.
  }
}

const children: Bun.Subprocess[] = [];

for (const service of services) {
  const proc = Bun.spawn({
    cmd: service.cmd,
    cwd: process.cwd(),
    env: process.env,
    stdout: "pipe",
    stderr: "pipe",
  });
  children.push(proc);
  void pipeLines(proc.stdout, service.name, service.color, process.stdout);
  void pipeLines(proc.stderr, service.name, service.color, process.stderr);
  void proc.exited.then((code) => {
    if (code !== 0) console.log(`${service.color}[${service.name}]\x1b[0m exited with code ${code}`);
  });
}

console.log("[dev] api :3401 · collab :3402 · web :5273 · worker");
console.log("[dev] infra must be running: bun run infra:up");

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    try {
      child.kill();
    } catch {
      // Already exited.
    }
  }
  setTimeout(() => process.exit(0), 200);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
