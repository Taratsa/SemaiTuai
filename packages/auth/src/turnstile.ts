export const TURNSTILE_FAILED = "Verifikasi anti-bot gagal. Tunggu kotak verifikasi selesai, lalu coba lagi.";

/**
 * Redeems the Turnstile token in the `X-Turnstile-Token` header. Tokens work once.
 * Off while TURNSTILE_SECRET is unset (local development); once set, every doubt is a refusal.
 */
export async function passesTurnstile(request: Request, action: "login" | "guest_submit"): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) return true;
  const token = request.headers.get("x-turnstile-token");
  if (!token || token.length > 2048) return false;
  const hostnames = (process.env.TURNSTILE_HOSTNAMES ?? "").split(",").map((name) => name.trim()).filter(Boolean);
  const body = new URLSearchParams({ secret, response: token });
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (ip) body.set("remoteip", ip);
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`siteverify ${response.status}`);
    const result = (await response.json()) as { success?: boolean; action?: string; hostname?: string };
    return result.success === true && result.action === action && hostnames.includes(result.hostname ?? "");
  } catch (error) {
    console.error("[turnstile] verification unavailable", error);
    return false;
  }
}
