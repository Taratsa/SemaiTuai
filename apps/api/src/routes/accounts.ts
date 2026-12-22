import { auth } from "@semai-tuai/auth";
import { db, organization, user as users } from "@semai-tuai/db";
import { createAccountSchema } from "@semai-tuai/shared";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { requireUser } from "../access";
import { HttpError, readJson } from "../http";

export const accountRoutes = new Hono();

/** Superadmin creates a ready-to-use account and optionally places it in a workspace. */
accountRoutes.post("/accounts", async (c) => {
  const caller = await requireUser(c);
  const [row] = await db.select({ role: users.role }).from(users).where(eq(users.id, caller.id)).limit(1);
  if (row?.role !== "superadmin") throw new HttpError(403, "Hanya superadmin yang dapat membuat akun");

  const input = await readJson(c, createAccountSchema);
  // Check everything that could fail before the account exists.
  if (input.organizationId) {
    const [workspace] = await db.select({ id: organization.id }).from(organization).where(eq(organization.id, input.organizationId)).limit(1);
    if (!workspace) throw new HttpError(404, "Ruang kerja tidak ditemukan");
  }
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
  if (existing) throw new HttpError(409, "Surel ini sudah dipakai akun lain");

  const { user } = await auth.api.createUser({
    body: { name: input.name, email: input.email, password: input.password, role: input.role },
  });
  if (input.organizationId) {
    await auth.api.addMember({ body: { userId: user.id, organizationId: input.organizationId, role: input.workspaceRole } });
  }
  return c.json({ id: user.id }, 201);
});
