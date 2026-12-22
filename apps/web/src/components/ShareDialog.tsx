import { useEffect, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { INVITABLE_ROLES, type InvitableRole } from "@semai-tuai/shared";
import { ROLE_HINTS, ROLE_LABELS, primaryRole } from "@semai-tuai/shared/permissions";
import { formatDateTime } from "@semai-tuai/shared";
import { Check, Copy, Link2, LoaderCircle, MailPlus, UserRound } from "lucide-react";
import { toast } from "sonner";
import { authClient } from "../lib/auth-client";
import { cn, colorForUser, initials, readErrorMessage } from "../lib/utils";
import { Button } from "./Button";
import { Modal } from "./Modal";

interface MemberView {
  id: string;
  userId: string;
  role: string;
  createdAt: string | Date;
  user?: { name?: string; email?: string; image?: string | null };
}

interface InvitationView {
  id: string;
  email: string;
  role?: string | null;
  status: string;
  expiresAt: string | Date;
}

function roleLabel(role: string | null | undefined): string {
  const primary = primaryRole(role);
  return primary ? ROLE_LABELS[primary] : (role ?? "Anggota");
}

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Tautan undangan disalin.");
  } catch {
    toast.error("Tidak dapat menyalin otomatis. Pilih lalu salin tautannya.");
  }
}

export function ShareDialog({
  open,
  onClose,
  organizationId,
  workspaceName,
  canInvite,
}: {
  open: boolean;
  onClose: () => void;
  organizationId: string;
  workspaceName: string;
  canInvite: boolean;
}) {
  const queryClient = useQueryClient();
  const { data: session } = authClient.useSession();
  const currentUserId = session?.user.id ?? "";
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InvitableRole>("editor");
  const [inviting, setInviting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const membersQuery = useQuery({
    queryKey: ["members", organizationId],
    queryFn: async () => {
      const { data, error: apiError } = await authClient.organization.listMembers({
        query: { organizationId, limit: 100 },
      });
      if (apiError) throw new Error(apiError.message ?? "Gagal memuat anggota");
      return (data?.members ?? []) as MemberView[];
    },
    enabled: open && Boolean(organizationId),
  });

  const invitationsQuery = useQuery({
    queryKey: ["invitations", organizationId],
    queryFn: async () => {
      const { data, error: apiError } = await authClient.organization.listInvitations({
        query: { organizationId },
      });
      if (apiError) throw new Error(apiError.message ?? "Gagal memuat undangan");
      return (data ?? []) as InvitationView[];
    },
    enabled: open && canInvite && Boolean(organizationId),
  });

  useEffect(() => {
    if (open) {
      setError(null);
      setInviteLink(null);
      setEmail("");
      setRole("editor");
    }
  }, [open]);

  /** Changes a member's workspace role, or removes them when `nextRole` is null. */
  async function changeMember(memberId: string, nextRole: InvitableRole | null) {
    const result = nextRole
      ? await authClient.organization.updateMemberRole({ memberId, role: nextRole, organizationId })
      : await authClient.organization.removeMember({ memberIdOrEmail: memberId, organizationId });
    if (result.error) toast.error(result.error.message ?? "Gagal mengubah anggota ini.");
    else toast.success(nextRole ? "Peran diperbarui." : "Anggota dihapus.");
    await queryClient.invalidateQueries({ queryKey: ["members", organizationId] });
  }

  async function onInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed) {
      setError("Masukkan alamat email orang yang ingin Anda undang.");
      return;
    }
    setError(null);
    setInviting(true);
    setInviteLink(null);
    try {
      const result = await authClient.organization.inviteMember({
        email: trimmed,
        role,
        organizationId,
      });
      if (result.error || !result.data) {
        setError(result.error?.message ?? "Gagal membuat undangan.");
        return;
      }
      const link = `${window.location.origin}/invite/${result.data.id}`;
      setInviteLink(link);
      setEmail("");
      toast.success("Undangan dibuat. Salin tautannya lalu kirimkan.");
      await queryClient.invalidateQueries({ queryKey: ["invitations", organizationId] });
    } catch (cause) {
      setError(readErrorMessage(cause));
    } finally {
      setInviting(false);
    }
  }

  async function copyInvitation(id: string) {
    await copyText(`${window.location.origin}/invite/${id}`);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1600);
  }

  const members = membersQuery.data ?? [];
  const pendingInvitations = (invitationsQuery.data ?? []).filter((invitation) => invitation.status === "pending");

  return (
    <Modal open={open} onClose={onClose} kicker="Kolaborasi" title={`Bagikan ${workspaceName}`} size="md">
      <div className="space-y-6 p-6">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-display text-[1.3rem] leading-tight font-semibold text-ink">Orang di ruang kerja ini</h3>
            <span className="rule-label">{members.length} anggota</span>
          </div>
          {membersQuery.isPending ? (
            <div className="flex items-center gap-2 rounded-xl border border-line bg-paper/50 px-4 py-4 text-[0.82rem] text-muted">
              <LoaderCircle className="h-4 w-4 animate-spin" />
              Memuat anggota…
            </div>
          ) : membersQuery.isError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[0.82rem] text-red-800">
              {readErrorMessage(membersQuery.error)}
            </div>
          ) : (
            <div className="divide-y divide-line rounded-xl border border-line bg-surface">
              {members.map((member) => {
                const name = member.user?.name ?? "Anggota";
                const memberRole = primaryRole(member.role);
                return (
                  <div key={member.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[0.72rem] font-semibold text-white"
                        style={{ backgroundColor: colorForUser(member.userId) }}
                      >
                        {initials(name)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-[0.86rem] font-medium text-ink">
                          {name}
                          {member.userId === currentUserId ? <span className="ml-1.5 text-[0.72rem] font-normal text-muted">(Anda)</span> : null}
                        </div>
                        <div className="truncate text-[0.76rem] text-muted">{member.user?.email ?? "—"}</div>
                      </div>
                    </div>
                    {canInvite && memberRole !== "owner" && member.userId !== currentUserId ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <select
                          aria-label={`Peran ${name}`}
                          value={memberRole ?? "viewer"}
                          onChange={(event) => void changeMember(member.id, event.target.value as InvitableRole)}
                          className="h-8 rounded-lg border border-line-strong bg-surface px-2 text-[0.76rem] text-ink"
                        >
                          {INVITABLE_ROLES.map((item) => (
                            <option key={item} value={item}>{ROLE_LABELS[item]}</option>
                          ))}
                        </select>
                        <Button variant="ghost" size="sm" onClick={() => void changeMember(member.id, null)}>Hapus</Button>
                      </div>
                    ) : (
                      <span
                        className={cn(
                          "shrink-0 rounded-full border px-2.5 py-1 text-[0.68rem] font-medium",
                          memberRole === "owner"
                            ? "border-accent/25 bg-accent-soft text-accent-dark"
                            : memberRole === "admin"
                              ? "border-moss/20 bg-moss-soft text-moss"
                              : "border-line bg-paper text-ink-soft",
                        )}
                      >
                        {roleLabel(member.role)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {canInvite ? (
          <section className="rounded-2xl border border-line bg-paper/55 p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink text-surface">
                <MailPlus className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-display text-[1.3rem] leading-tight font-semibold text-ink">Undang kolaborator</h3>
                <p className="mt-1 text-[0.8rem] leading-relaxed text-ink-soft">
                  Undangan hanya berlaku untuk ruang kerja ini. Versi ini tidak mengirim email — buat undangan, lalu
                  salin dan kirim tautannya sendiri.
                </p>
              </div>
            </div>

            <form onSubmit={onInvite} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-[1fr_10.5rem]">
                <label className="block">
                  <span className="mb-1.5 block text-[0.76rem] font-medium text-ink-soft">Email</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="editor@studio.id"
                    required
                    className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-muted/65 focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-[0.76rem] font-medium text-ink-soft">Peran</span>
                  <select
                    value={role}
                    onChange={(event) => setRole(event.target.value as InvitableRole)}
                    className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none"
                  >
                    {INVITABLE_ROLES.map((item) => (
                      <option key={item} value={item}>
                        {ROLE_LABELS[item]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="text-[0.74rem] leading-relaxed text-muted">{ROLE_HINTS[role]}</p>
              {error ? (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[0.8rem] text-red-800">
                  {error}
                </div>
              ) : null}
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[0.72rem] text-muted">Email akun mereka harus sama dengan undangan.</span>
                <Button type="submit" disabled={inviting} size="sm">
                  {inviting ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                  {inviting ? "Membuat…" : "Buat tautan undangan"}
                </Button>
              </div>
            </form>

            {inviteLink ? (
              <div className="mt-4 rounded-xl border border-moss/25 bg-moss-soft/70 p-3.5">
                <div className="rule-label !text-moss">Tautan undangan siap</div>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    readOnly
                    value={inviteLink}
                    onFocus={(event) => event.currentTarget.select()}
                    aria-label="Tautan undangan"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-moss/20 bg-surface px-2.5 font-mono text-[0.72rem] text-ink"
                  />
                  <Button variant="secondary" size="sm" onClick={() => void copyText(inviteLink)}>
                    <Copy className="h-3.5 w-3.5" />
                    Salin
                  </Button>
                </div>
                <p className="mt-2 text-[0.74rem] leading-relaxed text-moss">
                  Kirim tautan ini kepada orang yang diundang. Mereka masuk dengan email yang sama lalu menerimanya di halaman undangan.
                </p>
              </div>
            ) : null}

            {pendingInvitations.length > 0 ? (
              <div className="mt-5">
                <div className="rule-label mb-2">Undangan tertunda</div>
                <div className="space-y-2">
                  {pendingInvitations.map((invitation) => (
                    <div
                      key={invitation.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[0.82rem] font-medium text-ink">{invitation.email}</div>
                        <div className="text-[0.72rem] text-muted">
                          {roleLabel(invitation.role)} · kedaluwarsa {formatDateTime(new Date(invitation.expiresAt).toISOString())}
                        </div>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => void copyInvitation(invitation.id)}>
                        {copiedId === invitation.id ? <Check className="h-3.5 w-3.5 text-moss" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedId === invitation.id ? "Disalin" : "Salin tautan"}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </section>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-line bg-paper/60 px-4 py-3 text-[0.8rem] leading-relaxed text-ink-soft">
            <UserRound className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
            Hanya pemilik dan admin ruang kerja yang dapat mengundang orang atau mengelola peran. Hubungi salah satu
            dari mereka jika ada yang belum tergabung di buku ini.
          </div>
        )}
      </div>
    </Modal>
  );
}
