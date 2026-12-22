import { createHmac, timingSafeEqual } from "node:crypto";

interface CollabTokenPayload {
  sub: string;
  iat: number;
  exp: number;
}

function tokenSecret(): string {
  const secret = process.env.COLLAB_TOKEN_SECRET ?? process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("BETTER_AUTH_SECRET (or COLLAB_TOKEN_SECRET) must be configured");
  }
  return secret;
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function parsePayload(encoded: string): CollabTokenPayload | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.sub !== "string" || typeof record.iat !== "number" || typeof record.exp !== "number") {
      return null;
    }
    return { sub: record.sub, iat: record.iat, exp: record.exp };
  } catch {
    return null;
  }
}

export function signCollabToken(userId: string, ttlSeconds = 60 * 60): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: CollabTokenPayload = { sub: userId, iat: now, exp: now + ttlSeconds };
  const encoded = base64url(JSON.stringify(payload));
  const signature = createHmac("sha256", tokenSecret()).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

export function verifyCollabToken(token: string): CollabTokenPayload | null {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;

  const expected = createHmac("sha256", tokenSecret()).update(encoded).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  const payload = parsePayload(encoded);
  if (!payload) return null;
  if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
  return payload;
}
