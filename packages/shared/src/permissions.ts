/** Every account has exactly one role, and it applies to every book. */
export const ROLES = ["superadmin", "editor", "contributor"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  superadmin: "Superadmin",
  editor: "Editor",
  contributor: "Kontributor",
};

export const ROLE_HINTS: Record<Role, string> = {
  superadmin: "Semua hak editor, ditambah mengelola akun.",
  editor: "Mengubah naskah langsung, menyetujui usulan, dan menerbitkan buku.",
  contributor: "Mengusulkan buku, bab, dan perubahan; berlaku setelah disetujui. Dapat membuat EPUB.",
};

/** Unknown or missing values get the least privileged role. */
export function toRole(value: string | null | undefined): Role {
  return value === "superadmin" || value === "editor" ? value : "contributor";
}

/** Changing a book directly, deciding on proposals, and publishing. */
export function canEditBook(role: string | null | undefined): boolean {
  return toRole(role) !== "contributor";
}
