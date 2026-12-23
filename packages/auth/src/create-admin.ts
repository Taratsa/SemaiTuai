/**
 * Server-side superadmin bootstrap (there is no public way to get this role):
 *   bun packages/auth/src/create-admin.ts <email> ["Name"]     create or promote a superadmin
 *   bun packages/auth/src/create-admin.ts <email> --reset-2fa  remove a lost second factor
 */
import { randomBytes } from "node:crypto";
import { client, db, twoFactor, user } from "@semai-tuai/db";
import { eq } from "drizzle-orm";
import { auth } from "./index";

const [rawEmail, option] = process.argv.slice(2);
if (!rawEmail?.includes("@")) {
  console.error('usage: create-admin.ts <email> ["Name" | --reset-2fa]');
  process.exit(1);
}
const email = rawEmail.toLowerCase();
const [existing] = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);

if (option === "--reset-2fa") {
  if (!existing) throw new Error(`No account for ${email}`);
  await db.delete(twoFactor).where(eq(twoFactor.userId, existing.id));
  await db.update(user).set({ twoFactorEnabled: false }).where(eq(user.id, existing.id));
  console.log(`Two-factor sign-in removed for ${email}`);
} else if (existing) {
  await db.update(user).set({ role: "superadmin" }).where(eq(user.id, existing.id));
  console.log(`${email} is now superadmin (password unchanged)`);
} else {
  const password = process.env.ADMIN_PASSWORD ?? randomBytes(15).toString("base64url");
  await auth.api.createUser({ body: { email, password, name: option ?? "Admin" } });
  await db.update(user).set({ role: "superadmin" }).where(eq(user.email, email));
  console.log(`Superadmin created\n  email:    ${email}\n  password: ${password}\nChange it under Settings and turn on two-factor sign-in.`);
}
await client.close();
process.exit(0);
