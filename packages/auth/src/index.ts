import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { i18n } from "@better-auth/i18n";
import { db, invitation, member, schema, user as users } from "@semai-tuai/db";
import { ac, admin, editor, isAccountAdmin, owner, reviewer, viewer } from "@semai-tuai/shared/permissions";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { admin as accounts, organization, twoFactor } from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import { and, eq, gt } from "drizzle-orm";
import { AUTH_ERRORS_ID, CODELESS_AUTH_ERRORS_ID } from "./messages";

const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";
const baseURL = process.env.BETTER_AUTH_URL ?? webOrigin;

/** Sign-up is invite only: the link's invitation must be pending and addressed to this email. */
async function requireInvitation(id: string | null, email: unknown): Promise<void> {
  const [row] = id && typeof email === "string"
    ? await db
        .select({ email: invitation.email })
        .from(invitation)
        .where(and(eq(invitation.id, id), eq(invitation.status, "pending"), gt(invitation.expiresAt, new Date())))
        .limit(1)
    : [];
  if (!row || row.email.toLowerCase() !== String(email).toLowerCase()) {
    throw new APIError("FORBIDDEN", {
      message: "Pendaftaran hanya melalui undangan. Gunakan tautan undangan Anda dan email yang diundang.",
    });
  }
}

async function isSuperadmin(userId: unknown): Promise<boolean> {
  if (typeof userId !== "string") return false;
  const [row] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  return row?.role === "superadmin";
}

/** A workspace's other owners can't demote or remove the superadmin. */
async function protectSuperadmin({ user }: { user: { id: string } }): Promise<void> {
  if (await isSuperadmin(user.id)) throw new APIError("FORBIDDEN", { message: "Superadmin tidak dapat diubah atau dihapus" });
}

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
  },
  advanced: {
    // Cloudflare Tunnel puts the real client address here; rate limits are per address.
    ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"] },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-up/email") {
        await requireInvitation(ctx.headers?.get("x-invitation-id") ?? null, ctx.body?.email);
        return;
      }
      // Accounts are disabled, never deleted (books reference their authors), and never impersonated.
      if (["/admin/impersonate-user", "/admin/remove-user", "/admin/update-user"].includes(ctx.path)) {
        throw new APIError("FORBIDDEN", { message: "Tindakan ini dinonaktifkan" });
      }
      // Over HTTP only the superadmin creates accounts; server code (no request) is trusted.
      if (ctx.path === "/admin/create-user" && ctx.request) {
        const session = await getSessionFromCtx(ctx);
        if (!session || !(await isSuperadmin(session.user.id))) {
          throw new APIError("FORBIDDEN", { message: "Hanya superadmin yang dapat membuat akun" });
        }
      }
      if (ctx.path.startsWith("/admin/")) {
        if ([ctx.body?.role].flat().join(",").includes("superadmin")) {
          throw new APIError("FORBIDDEN", { message: "Superadmin hanya dapat diberikan dari server" });
        }
        // Admins can't disable, reset, re-role, or read the sessions of a superadmin.
        const target = ctx.body?.userId ?? ctx.query?.userId;
        if (await isSuperadmin(target)) {
          const session = await getSessionFromCtx(ctx);
          if (!session || !(await isSuperadmin(session.user.id))) {
            throw new APIError("FORBIDDEN", { message: "Superadmin tidak dapat diubah atau dihapus" });
          }
        }
      }
      if (ctx.path === "/admin/set-role") {
        const session = await getSessionFromCtx(ctx);
        if (session?.user.id === ctx.body?.userId) {
          throw new APIError("FORBIDDEN", { message: "Anda tidak dapat mengubah peran akun sendiri" });
        }
      }
    }),
  },
  plugins: [
    i18n({ defaultLocale: "id", translations: { id: AUTH_ERRORS_ID } }),
    accounts({
      roles: { superadmin: adminAc, admin: adminAc, user: userAc },
      adminRoles: ["superadmin", "admin"],
    }),
    twoFactor({ issuer: "semai-tuai" }),
    organization({
      allowUserToCreateOrganization: (user) => "role" in user && typeof user.role === "string" && isAccountAdmin(user.role),
      organizationHooks: {
        // The superadmin owns every workspace, so every access check covers them without special cases.
        async afterCreateOrganization({ organization: workspace, user: creator }) {
          const supers = await db.select({ id: users.id }).from(users).where(eq(users.role, "superadmin"));
          const missing = supers.filter((row) => row.id !== creator.id);
          if (missing.length === 0) return;
          await db.insert(member).values(
            missing.map((row) => ({ id: crypto.randomUUID(), organizationId: workspace.id, userId: row.id, role: "owner", createdAt: new Date() })),
          );
        },
        beforeUpdateMemberRole: protectSuperadmin,
        beforeRemoveMember: protectSuperadmin,
      },
      ac,
      roles: { owner, admin, editor, reviewer, viewer },
      async sendInvitationEmail(data) {
        // No SMTP in v1: the invite link containing data.id is shown in the UI
        // by the member who created the invitation.
        void data;
      },
    }),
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
