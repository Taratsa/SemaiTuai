import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { i18n } from "@better-auth/i18n";
import { db, schema } from "@semai-tuai/db";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { admin as accounts, twoFactor } from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import { AUTH_ERRORS_ID, CODELESS_AUTH_ERRORS_ID } from "./messages";
import { passesTurnstile, TURNSTILE_FAILED } from "./turnstile";

const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";
const baseURL = process.env.BETTER_AUTH_URL ?? webOrigin;

export const auth = betterAuth({
  appName: "semai-tuai",
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL,
  trustedOrigins: [
    ...new Set([
      webOrigin,
      baseURL,
      ...(process.env.TRUSTED_ORIGINS ?? "")
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    ]),
  ],
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // Accounts are created by the superadmin (or from the server's command line).
    disableSignUp: true,
  },
  advanced: {
    // Cloudflare Tunnel puts the real client address here; rate limits are per address.
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"] },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/email" && ctx.request && !(await passesTurnstile(ctx.request, "login"))) {
        throw new APIError("FORBIDDEN", { message: TURNSTILE_FAILED });
      }
      // Accounts are disabled, never deleted (books reference their authors), and never impersonated.
      if (["/admin/impersonate-user", "/admin/remove-user", "/admin/update-user"].includes(ctx.path)) {
        throw new APIError("FORBIDDEN", { message: "Tindakan ini dinonaktifkan" });
      }
      // Only the superadmin reaches /admin/*; the role itself is granted only from the server.
      if (ctx.path.startsWith("/admin/") && ctx.request) {
        if ([ctx.body?.role, ctx.body?.data?.role].flat().join(",").includes("superadmin")) {
          throw new APIError("FORBIDDEN", { message: "Superadmin hanya dapat diberikan dari server" });
        }
        if (ctx.path === "/admin/set-role") {
          const session = await getSessionFromCtx(ctx);
          if (session?.user.id === ctx.body?.userId) {
            throw new APIError("FORBIDDEN", { message: "Anda tidak dapat mengubah peran akun sendiri" });
          }
        }
      }
    }),
  },
  plugins: [
    i18n({ defaultLocale: "id", translations: { id: AUTH_ERRORS_ID } }),
    accounts({
      roles: { superadmin: adminAc, editor: userAc, contributor: userAc },
      adminRoles: ["superadmin"],
      defaultRole: "contributor",
    }),
    twoFactor({ issuer: "semai-tuai" }),
  ],
});

/**
 * `auth.handler`, plus translation of the errors the i18n plugin's after hook never sees:
 * rate limiting and origin checks answer before the endpoint runs, and some errors have no code.
 */
export async function handleAuthRequest(request: Request): Promise<Response> {
  const response = await auth.handler(request);
  if (response.status < 400 || !response.headers.get("content-type")?.includes("application/json")) return response;
  const body = (await response.clone().json()) as { code?: string; message?: string } | null;
  const message = body?.code ? AUTH_ERRORS_ID[body.code] : CODELESS_AUTH_ERRORS_ID[body?.message ?? ""];
  if (!message || message === body?.message) return response;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return Response.json({ ...body, message }, { status: response.status, headers });
}
