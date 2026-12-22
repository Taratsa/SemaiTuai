import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { ROLE_LABELS, ROLE_HINTS, primaryRole } from "@semai-tuai/shared/permissions";
import { ArrowRight, CheckCircle2, LoaderCircle, MailCheck, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Brand } from "../components/Brand";
import { Button } from "../components/Button";
import { authClient } from "../lib/auth-client";
import { readErrorMessage } from "../lib/utils";

interface InvitationDetails {
  id: string;
  email: string;
  role?: string | null;
  status: string;
  expiresAt: string | Date;
  organizationId: string;
  organizationName: string;
  inviterEmail: string;
}

export function InvitePage() {
  const { invitationId } = useParams({ from: "/invite/$invitationId" });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const user = session?.user ?? null;
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionPending && !user) {
      void navigate({ to: "/login", search: { next: `/invite/${invitationId}` } });
    }
  }, [sessionPending, user, navigate, invitationId]);

  const invitationQuery = useQuery({
    queryKey: ["invitation", invitationId, user?.id ?? "anonymous"],
    queryFn: async () => {
      const { data, error } = await authClient.organization.getInvitation({ query: { id: invitationId } });
      if (error || !data) throw new Error(error?.message ?? "Undangan ini tidak ditemukan.");
      return data as unknown as InvitationDetails;
    },
    enabled: Boolean(user) && Boolean(invitationId),
    retry: false,
  });

  async function accept() {
    setAccepting(true);
    setAcceptError(null);
    try {
      const result = await authClient.organization.acceptInvitation({ invitationId });
      if (result.error) {
        setAcceptError(result.error.message ?? "Tidak dapat menerima undangan ini.");
        return;
      }
      const organizationId = invitationQuery.data?.organizationId;
      if (organizationId) {
        try {
          window.localStorage.setItem("semai-tuai.activeWorkspace", organizationId);
        } catch {
          // Ignore storage failures.
        }
      }
      setAccepted(true);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["workspaces"] }),
        queryClient.invalidateQueries({ queryKey: ["members"] }),
        queryClient.invalidateQueries({ queryKey: ["books"] }),
      ]);
      toast.success(`Anda telah bergabung dengan ${invitationQuery.data?.organizationName ?? "ruang kerja"}.`);
      void navigate({ to: "/" });
    } catch (cause) {
      setAcceptError(readErrorMessage(cause));
    } finally {
      setAccepting(false);
    }
  }

  if (sessionPending || !user) {
    return (
      <div className="paper-grain flex h-dvh items-center justify-center">
        <LoaderCircle className="h-5 w-5 animate-spin text-accent" />
      </div>
    );
  }

  const invitation = invitationQuery.data;
  const role = primaryRole(invitation?.role);

  return (
    <div className="paper-grain flex min-h-dvh flex-col">
      <header className="px-6 py-6 sm:px-10">
        <Brand />
      </header>
      <main className="mx-auto flex w-full max-w-lg flex-1 items-start justify-center px-5 pb-20 sm:items-center">
        <div className="w-full overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_30px_80px_-50px_rgba(29,26,22,0.45)]">
          <div className="border-b border-line bg-paper/55 px-6 py-5 sm:px-8">
            <div className="rule-label mb-1.5">Undangan</div>
            <h1 className="font-display text-[2rem] leading-[1.05] font-medium tracking-[-0.025em] text-ink">
              {accepted ? "Anda sudah bergabung." : "Gabung ke ruang kerja."}
            </h1>
          </div>

          <div className="p-6 sm:p-8">
            {invitationQuery.isPending ? (
              <div className="flex items-center gap-2 text-[0.86rem] text-muted">
                <LoaderCircle className="h-4 w-4 animate-spin" />
                Memeriksa undangan Anda…
              </div>
            ) : invitationQuery.isError ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="text-[0.84rem] leading-relaxed">
                    {readErrorMessage(invitationQuery.error, "Undangan ini tidak tersedia.")}
                    <div className="mt-1 text-[0.78rem] opacity-80">
                      Masuk sebagai {user.email}. Undangan hanya berlaku untuk alamat email penerimanya.
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to="/"
                    className="inline-flex h-10 items-center rounded-lg border border-line-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-paper"
                  >
                    Kembali ke semai-tuai
                  </Link>
                  <Button variant="ghost" onClick={() => void authClient.signOut().then(() => navigate({ to: "/login", search: { next: `/invite/${invitationId}` } }))}>
                    Masuk dengan akun lain
                  </Button>
                </div>
              </div>
            ) : invitation && accepted ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-moss" />
                  <div>
                    <div className="font-display text-[1.35rem] font-medium text-ink">
                      Selamat datang di {invitation.organizationName}.
                    </div>
                    <p className="mt-1 text-[0.84rem] leading-relaxed text-ink-soft">
                      Mengarahkan Anda ke daftar buku…
                    </p>
                  </div>
                </div>
              </div>
            ) : invitation ? (
              <div className="space-y-5">
                <div className="grid gap-3 rounded-xl border border-line bg-paper/45 p-4">
                  <div className="flex items-center gap-3">
                    <MailCheck className="h-4 w-4 shrink-0 text-accent" />
                    <div>
                      <div className="text-[0.78rem] text-muted">Ruang kerja</div>
                      <div className="font-display text-[1.35rem] leading-tight font-semibold text-ink">
                        {invitation.organizationName}
                      </div>
                    </div>
                  </div>
                  <div className="h-px bg-line" />
                  <div className="grid gap-2 text-[0.82rem] text-ink-soft sm:grid-cols-2">
                    <div>
                      <span className="text-muted">Diundang oleh</span>
                      <div className="font-medium break-all text-ink">{invitation.inviterEmail}</div>
                    </div>
                    <div>
                      <span className="text-muted">Peran Anda</span>
                      <div className="font-medium text-ink">{role ? ROLE_LABELS[role] : "Anggota"}</div>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-muted">Dikirim ke</span>
                      <div className="font-medium break-all text-ink">{invitation.email}</div>
                    </div>
                  </div>
                </div>
                <p className="text-[0.82rem] leading-relaxed text-ink-soft">
                  {role ? ROLE_HINTS[role] : "Anda dapat mengakses buku di ruang kerja ini dan berkolaborasi dengan tim."}
                </p>
                {acceptError ? (
                  <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[0.82rem] text-red-800">
                    {acceptError}
                  </div>
                ) : null}
                <Button size="lg" className="w-full" onClick={() => void accept()} disabled={accepting}>
                  {accepting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                  {accepting ? "Bergabung…" : `Gabung ke ${invitation.organizationName}`}
                </Button>
                <p className="text-center text-[0.74rem] text-muted">
                  Masuk sebagai {user.email}. Untuk menolak, cukup tinggalkan halaman ini.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </main>
    </div>
  );
}
