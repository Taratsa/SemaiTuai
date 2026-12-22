/**
 * Server-side account bootstrap (there is no public way to become an admin):
 *   bun packages/auth/src/create-admin.ts <email> ["Name"]     create or promote an admin
 *   bun packages/auth/src/create-admin.ts <email> --superadmin  make an existing account superadmin
 *   bun packages/auth/src/create-admin.ts <email> --reset-2fa  remove a lost second factor
 */
import { randomBytes } from "node:crypto";
import { db, member, organization, pool, twoFactor, user } from "@semai-tuai/db";
import { eq } from "drizzle-orm";
import { auth } from "./index";

const [rawEmail, option] = process.argv.slice(2);
if (!rawEmail?.includes("@")) {
  console.error('usage: create-admin.ts <email> ["Name" | --superadmin | --reset-2fa]');
  process.exit(1);
}
const email = rawEmail.toLowerCase();
const [existing] = await db.select({ id: user.id, role: user.role }).from(user).where(eq(user.email, email)).limit(1);

if (option === "--reset-2fa") {
  if (!existing) throw new Error(`No account for ${email}`);
  await db.delete(twoFactor).where(eq(twoFactor.userId, existing.id));
  await db.update(user).set({ twoFactorEnabled: false }).where(eq(user.id, existing.id));
  console.log(`Two-factor sign-in removed for ${email}`);
} else if (option === "--superadmin") {
  if (!existing) throw new Error(`No account for ${email}; create it first`);
  await db.update(user).set({ role: "superadmin" }).where(eq(user.id, existing.id));
  // Own every existing workspace; new ones add superadmins automatically.
  const workspaces = await db.select({ id: organization.id }).from(organization);
  const memberships = await db.select().from(member).where(eq(member.userId, existing.id));
  for (const workspace of workspaces) {
    const current = memberships.find((row) => row.organizationId === workspace.id);
    if (current) await db.update(member).set({ role: "owner" }).where(eq(member.id, current.id));
    else await db.insert(member).values({ id: crypto.randomUUID(), organizationId: workspace.id, userId: existing.id, role: "owner", createdAt: new Date() });
  }
  console.log(`${email} is now superadmin and owner of ${workspaces.length} workspace(s)`);
} else if (existing?.role === "superadmin") {
  console.log(`${email} is already superadmin`);
} else if (existing) {
  await db.update(user).set({ role: "admin" }).where(eq(user.id, existing.id));
  console.log(`${email} is now an admin (password unchanged)`);
} else {
  const password = process.env.ADMIN_PASSWORD ?? randomBytes(15).toString("base64url");
  await auth.api.createUser({ body: { email, password, name: option ?? "Admin", role: "admin" } });
  console.log(`Admin created\n  email:    ${email}\n  password: ${password}\nChange it under Settings and turn on two-factor sign-in.`);
}
await pool.end();
process.exit(0);
