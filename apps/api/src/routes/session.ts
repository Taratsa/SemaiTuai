import { signCollabToken } from "@semai-tuai/auth/tokens";
import { APP_NAME, type MeResponse } from "@semai-tuai/shared";
import { Hono } from "hono";
import { requireUser } from "../access";

export const sessionRoutes = new Hono();

sessionRoutes.get("/health", (c) => c.json({ ok: true, name: APP_NAME }));

sessionRoutes.get("/me", async (c) => {
  const user = await requireUser(c);
  const response: MeResponse = { user };
  return c.json(response);
});

sessionRoutes.get("/collab/token", async (c) => {
  const user = await requireUser(c);
  const expiresIn = 60 * 60;
  return c.json({ token: signCollabToken(user.id, expiresIn), expiresIn });
});
