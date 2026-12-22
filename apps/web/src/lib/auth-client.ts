import { ac, admin, editor, owner, reviewer, viewer } from "@semai-tuai/shared/permissions";
import { adminClient, organizationClient, twoFactorClient } from "better-auth/client/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  plugins: [
    adminClient({ roles: { superadmin: adminAc, admin: adminAc, user: userAc } }),
    twoFactorClient(),
    organizationClient({
      ac,
      roles: { owner, admin, editor, reviewer, viewer },
    }),
  ],
});
