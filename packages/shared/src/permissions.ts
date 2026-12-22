import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements, ownerAc } from "better-auth/plugins/organization/access";

const BOOK_ACTIONS = ["create", "view", "edit", "build", "share", "update", "delete"] as const;
const EDITOR_BOOK_ACTIONS = ["create", "view", "edit", "build", "share", "update"] as const;

const statement = {
  ...defaultStatements,
  book: BOOK_ACTIONS,
} as const;

export const ac = createAccessControl(statement);

export const owner = ac.newRole({
  ...ownerAc.statements,
  book: [...BOOK_ACTIONS],
});

export const admin = ac.newRole({
  ...adminAc.statements,
  book: [...BOOK_ACTIONS],
});

export const editor = ac.newRole({
  book: [...EDITOR_BOOK_ACTIONS],
});

export const reviewer = ac.newRole({
  book: ["view"],
});

export const viewer = ac.newRole({
  book: ["view"],
});

export const APP_ROLES = { owner, admin, editor, reviewer, viewer } as const;
export type AppRole = keyof typeof APP_ROLES;

export const ROLE_LABELS: Record<AppRole, string> = {
  owner: "Pemilik",
  admin: "Admin",
  editor: "Editor",
  reviewer: "Peninjau",
  viewer: "Pembaca",
};

export const ROLE_HINTS: Record<AppRole, string> = {
  owner: "Kendali penuh, termasuk pengaturan dan anggota ruang kerja.",
  admin: "Mengelola buku, pembuatan EPUB, dan anggota ruang kerja.",
  editor: "Mengusulkan buku, bab, dan perubahan; berlaku setelah disetujui. Dapat membuat EPUB.",
  reviewer: "Membaca bab dan memberi masukan; tidak dapat mengubah naskah.",
  viewer: "Hanya dapat melihat buku, pindaian, dan hasil pembuatan EPUB.",
};

const ROLE_CAN_EDIT: Record<AppRole, boolean> = {
  owner: true,
  admin: true,
  editor: false,
  reviewer: false,
  viewer: false,
};
const ROLE_CAN_MANAGE: Record<AppRole, boolean> = {
  owner: true,
  admin: true,
  editor: false,
  reviewer: false,
  viewer: false,
};

export function primaryRole(role: string | null | undefined): AppRole | null {
  const first = (role ?? "").split(",")[0]?.trim();
  if (first && first in APP_ROLES) return first as AppRole;
  return null;
}

export function canEditBook(role: string | null | undefined): boolean {
  const primary = primaryRole(role);
  return primary !== null && ROLE_CAN_EDIT[primary];
}

export function canManageBook(role: string | null | undefined): boolean {
  const primary = primaryRole(role);
  return primary !== null && ROLE_CAN_MANAGE[primary];
}

/** May add things: owners and admins directly, editors as proposals that need approval. */
export function canContribute(role: string | null | undefined): boolean {
  return canEditBook(role) || primaryRole(role) === "editor";
}

export function canBuildBook(role: string | null | undefined): boolean {
  return canContribute(role);
}

export function canShareBook(role: string | null | undefined): boolean {
  return canManageBook(role);
}

/** Account roles (not workspace roles). `superadmin` is granted only from the server's command line. */
export type AccountRole = "superadmin" | "admin" | "user";

export function isAccountAdmin(role: string | null | undefined): boolean {
  return role === "admin" || role === "superadmin";
}
