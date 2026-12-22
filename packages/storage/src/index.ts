import { createReadStream } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Readable } from "node:stream";

export interface StoredFile {
  key: string;
  size: number;
}

export class LocalStorage {
  readonly root: string;

  constructor(root: string) {
    this.root = path.resolve(root);
  }

  absolutePath(key: string): string {
    const normalized = key.replace(/^\/+/, "");
    const resolved = path.resolve(this.root, normalized);
    if (resolved !== this.root && !resolved.startsWith(`${this.root}${path.sep}`)) {
      throw new Error(`Invalid storage key: ${key}`);
    }
    return resolved;
  }

  async ensureDir(keyPrefix: string): Promise<void> {
    await mkdir(this.absolutePath(keyPrefix), { recursive: true });
  }

  async writeBytes(key: string, data: Uint8Array | string): Promise<StoredFile> {
    const target = this.absolutePath(key);
    await mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temp, data);
    await rename(temp, target);
    const info = await stat(target);
    return { key, size: info.size };
  }

  async writeText(key: string, text: string): Promise<StoredFile> {
    return this.writeBytes(key, text);
  }

  async readBytes(key: string): Promise<Uint8Array> {
    return readFile(this.absolutePath(key));
  }

  async readText(key: string): Promise<string> {
    return readFile(this.absolutePath(key), "utf8");
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.absolutePath(key));
      return true;
    } catch {
      return false;
    }
  }

  async size(key: string): Promise<number> {
    const info = await stat(this.absolutePath(key));
    return info.size;
  }

  createReadStream(key: string): Readable {
    return createReadStream(this.absolutePath(key));
  }

  async remove(key: string): Promise<void> {
    await rm(this.absolutePath(key), { recursive: true, force: true });
  }

  async removePrefix(prefix: string): Promise<void> {
    await rm(this.absolutePath(prefix), { recursive: true, force: true });
  }

  async list(prefix: string): Promise<string[]> {
    const dir = this.absolutePath(prefix);
    try {
      const entries = await readdir(dir, { withFileTypes: true });
      return entries.filter((entry) => entry.isFile()).map((entry) => entry.name);
    } catch {
      return [];
    }
  }

  async move(fromKey: string, toKey: string): Promise<void> {
    const from = this.absolutePath(fromKey);
    const to = this.absolutePath(toKey);
    await mkdir(path.dirname(to), { recursive: true });
    await rename(from, to);
  }

  tempKey(label = "upload"): string {
    const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, "_");
    return `tmp/${safeLabel}-${crypto.randomUUID()}`;
  }
}

export type Storage = LocalStorage;

let defaultStorage: LocalStorage | null = null;

export function getStorage(): LocalStorage {
  if (!defaultStorage) {
    const root = process.env.STORAGE_DIR ?? path.resolve(process.cwd(), ".data/storage");
    defaultStorage = new LocalStorage(root);
  }
  return defaultStorage;
}
