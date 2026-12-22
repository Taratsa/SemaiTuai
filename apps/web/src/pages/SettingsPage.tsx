import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { PublicNav } from "../components/PublicNav";
import { Brand } from "../components/Brand";
import { Button } from "../components/Button";
import { authClient } from "../lib/auth-client";
import { isAccountAdmin, ROLE_LABELS } from "@semai-tuai/shared/permissions";
import { INVITABLE_ROLES } from "@semai-tuai/shared";
import { useWorkspaces } from "../hooks/useWorkspaces";
import { apiFetch } from "../lib/api";
import { cn, readErrorMessage } from "../lib/utils";

const INPUT = "h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none";

/** Runs a Better Auth call and reports its outcome; resolves to the data, or null on failure. */
async function run<T>(call: Promise<{ data: T | null; error: { message?: string } | null }>, success?: string): Promise<T | null> {
  try {
    const { data, error } = await call;
    if (error) {
      toast.error(error.message ?? "Tindakan tidak berhasil.");
      return null;
    }
    if (success) toast.success(success);
    return data;
  } catch (cause) {
    toast.error(readErrorMessage(cause));
    return null;
  }
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="font-display text-[1.45rem] font-semibold text-ink">{title}</h2>
      {hint ? <p className="mt-1 text-[0.82rem] text-ink-soft">{hint}</p> : null}
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}

function Field({ label, ...props }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[0.76rem] font-medium text-ink-soft">{label}</span>
      <input className={INPUT} {...props} />
    </label>
  );
}

function Profile({ name, email }: { name: string; email: string }) {
  const [value, setValue] = useState(name);
  return (
    <Section title="Profil" hint={`Masuk sebagai ${email}`}>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void run(authClient.updateUser({ name: value.trim() }), "Nama disimpan.");
        }}
      >
        <div className="min-w-52 flex-1">
          <Field label="Nama tampilan" value={value} required minLength={2} maxLength={80} onChange={(event) => setValue(event.target.value)} />
        </div>
        <Button type="submit">Simpan</Button>
      </form>
    </Section>
  );
}

function Password() {
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNext] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const done = await run(authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true }), "Kata sandi diubah. Perangkat lain telah dikeluarkan.");
    if (done) {
      setCurrent("");
      setNext("");
    }
  }
  return (
    <Section title="Kata sandi">
      <form onSubmit={submit} className="space-y-3">
        <Field label="Kata sandi saat ini" type="password" autoComplete="current-password" required value={currentPassword} onChange={(event) => setCurrent(event.target.value)} />
        <Field label="Kata sandi baru (minimal 8 karakter)" type="password" autoComplete="new-password" required minLength={8} value={newPassword} onChange={(event) => setNext(event.target.value)} />
        <Button type="submit">Ubah kata sandi</Button>
      </form>
    </Section>
  );
}

interface Setup {
  secret: string;
  qr: string;
  backupCodes: string[];
}

function TwoFactor({ enabled }: { enabled: boolean }) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function start(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    if (enabled) {
      if (await run(authClient.twoFactor.disable({ password }), "Verifikasi dua langkah dinonaktifkan.")) setCodes(null);
    } else {
      const data = await run(authClient.twoFactor.enable({ password }));
      if (data && "totpURI" in data) {
        setSetup({
          secret: new URL(data.totpURI).searchParams.get("secret") ?? "",
          qr: await QRCode.toDataURL(data.totpURI, { margin: 1, width: 200 }),
          backupCodes: data.backupCodes,
        });
      }
    }
    setPassword("");
    setBusy(false);
  }

  async function confirm(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    if (await run(authClient.twoFactor.verifyTotp({ code }), "Verifikasi dua langkah diaktifkan.")) {
      setCodes(setup?.backupCodes ?? null);
      setSetup(null);
    }
    setCode("");
    setBusy(false);
  }

  async function regenerate() {
    const data = await run(authClient.twoFactor.generateBackupCodes({ password }), "Kode cadangan baru dibuat. Kode lama tidak berlaku lagi.");
    if (data) {
      setCodes(data.backupCodes);
      setPassword("");
    }
  }

  return (
    <Section title="Verifikasi dua langkah" hint={enabled ? "Aktif. Saat masuk, Anda diminta kode dari aplikasi autentikator." : "Nonaktif. Tambahkan kode dari aplikasi autentikator saat masuk."}>
      {setup ? (
        <form onSubmit={confirm} className="space-y-3">
          <p className="text-[0.82rem] text-ink-soft">Pindai dengan aplikasi autentikator, lalu masukkan kode 6 digit yang muncul.</p>
          <img src={setup.qr} alt="Kode QR autentikator" width={200} height={200} className="rounded-lg border border-line" />
          <p className="font-mono text-[0.74rem] break-all text-muted">Kunci manual: {setup.secret}</p>
          <Field label="Kode 6 digit" inputMode="numeric" autoComplete="one-time-code" required pattern="\d{6}" value={code} onChange={(event) => setCode(event.target.value)} />
          <Button type="submit" disabled={busy}>Aktifkan</Button>
        </form>
      ) : (
        <form onSubmit={start} className="space-y-3">
          <Field label="Kata sandi Anda" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant={enabled ? "outline" : "primary"} disabled={busy}>{enabled ? "Nonaktifkan" : "Siapkan"}</Button>
            {enabled ? (
              <Button variant="ghost" disabled={!password} onClick={() => void regenerate()}>Kode cadangan baru</Button>
            ) : null}
          </div>
        </form>
      )}
      {codes ? (
        <div className="rounded-lg border border-amber/25 bg-amber-soft p-3">
          <p className="text-[0.8rem] text-ink">Simpan kode cadangan ini sekarang. Tiap kode berlaku sekali jika ponsel Anda hilang; kode tidak akan ditampilkan lagi.</p>
          <pre className="mt-2 grid grid-cols-2 gap-1 font-mono text-[0.8rem]">{codes.map((item) => <span key={item}>{item}</span>)}</pre>
        </div>
      ) : null}
    </Section>
  );
}

function Sessions({ currentToken }: { currentToken: string }) {
  const queryClient = useQueryClient();
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: async () => (await authClient.listSessions()).data ?? [] });
  const others = sessions.data?.filter((item) => item.token !== currentToken) ?? [];
  return (
    <Section title="Perangkat yang masuk">
      {sessions.data?.map((item) => (
        <div key={item.id} className="flex justify-between gap-3 text-[0.8rem]">
          <span className="truncate text-ink">{item.userAgent || "Perangkat tidak dikenal"}</span>
          <span className="shrink-0 text-muted">{item.token === currentToken ? "Perangkat ini" : item.ipAddress}</span>
        </div>
      ))}
      <Button
        variant="outline"
        disabled={others.length === 0}
        onClick={async () => {
          await run(authClient.revokeOtherSessions(), "Perangkat lain telah dikeluarkan.");
          await queryClient.invalidateQueries({ queryKey: ["sessions"] });
        }}
      >
        Keluarkan perangkat lain
      </Button>
    </Section>
  );
}

/** Readable random password; getRandomValues also works on plain-HTTP (Tailscale) addresses. */
function randomPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(14)), (byte) => alphabet[byte % alphabet.length]).join("");
}

function CreateAccount({ onCreated }: { onCreated: () => void }) {
  const workspaces = useWorkspaces().workspaces;
  const empty = { name: "", email: "", role: "user", organizationId: "", workspaceRole: "editor" };
  const [form, setForm] = useState(empty);
  const [password, setPassword] = useState(randomPassword);
  const [created, setCreated] = useState<{ email: string; password: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof empty) => (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await apiFetch("/api/accounts", { method: "POST", json: { ...form, password, organizationId: form.organizationId || undefined } });
      setCreated({ email: form.email.trim().toLowerCase(), password });
      setForm(empty);
      setPassword(randomPassword());
      onCreated();
    } catch (cause) {
      toast.error(readErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-line bg-paper/60 p-3">
      <h3 className="rule-label">Buat akun</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama" required minLength={2} maxLength={80} autoComplete="off" value={form.name} onChange={set("name")} />
        <Field label="Surel" type="email" required autoComplete="off" value={form.email} onChange={set("email")} />
        <Field label="Kata sandi awal" required minLength={8} autoComplete="off" value={password} onChange={(event) => setPassword(event.target.value)} />
        <label className="block">
          <span className="mb-1.5 block text-[0.76rem] font-medium text-ink-soft">Peran akun</span>
          <select className={INPUT} value={form.role} onChange={set("role")}>
            <option value="user">Pengguna</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[0.76rem] font-medium text-ink-soft">Ruang kerja</span>
          <select className={INPUT} value={form.organizationId} onChange={set("organizationId")}>
            <option value="">Tanpa ruang kerja</option>
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>{workspace.name}</option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[0.76rem] font-medium text-ink-soft">Peran di ruang kerja</span>
          <select className={INPUT} disabled={!form.organizationId} value={form.workspaceRole} onChange={set("workspaceRole")}>
            {INVITABLE_ROLES.map((role) => (
              <option key={role} value={role}>{ROLE_LABELS[role]}</option>
            ))}
          </select>
        </label>
      </div>
      <Button type="submit" disabled={busy}>Buat akun</Button>
      {created ? (
        <div role="status" className="rounded-lg border border-moss/25 bg-moss-soft p-3 text-[0.8rem] text-ink">
          Akun dibuat. Kirimkan secara pribadi, lalu minta pemiliknya mengganti kata sandi.
          <pre className="mt-2 font-mono text-[0.76rem] whitespace-pre-wrap select-all">{`Surel: ${created.email}\nKata sandi: ${created.password}`}</pre>
        </div>
      ) : null}
    </form>
  );
}

function Accounts({ currentUserId, viewerRole }: { currentUserId: string; viewerRole: string }) {
  const queryClient = useQueryClient();
  const [resetId, setResetId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const users = useQuery({
    queryKey: ["accounts"],
    queryFn: async () => {
      const { data, error } = await authClient.admin.listUsers({ query: { limit: 200, sortBy: "createdAt" } });
      if (error) throw new Error(error.message);
      return data.users;
    },
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["accounts"] });

  async function resetPassword(event: FormEvent, userId: string) {
    event.preventDefault();
    if (await run(authClient.admin.setUserPassword({ userId, newPassword }), "Kata sandi diatur. Kirimkan kepada pemilik akun secara pribadi.")) {
      await run(authClient.admin.revokeUserSessions({ userId }));
      setResetId(null);
      setNewPassword("");
    }
  }

  return (
    <Section title="Akun" hint="Admin mengelola akun dan membuat ruang kerja. Anggota bergabung lewat undangan; hak mereka atas buku ditentukan oleh peran di ruang kerja.">
      {viewerRole === "superadmin" ? <CreateAccount onCreated={() => void refresh()} /> : null}
      {users.isError ? <p className="text-[0.82rem] text-red-800">{readErrorMessage(users.error)}</p> : null}
      {users.data?.map((account) => {
        const self = account.id === currentUserId;
        const locked = self || (account.role === "superadmin" && viewerRole !== "superadmin");
        return (
          <div key={account.id} className="rounded-lg border border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 text-[0.82rem]">
                <div className={cn("font-medium text-ink", account.banned && "line-through")}>{account.name}{self ? " (Anda)" : ""}</div>
                <div className="truncate text-muted">{account.email}</div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {account.role === "superadmin" ? (
                  <span className="rounded-full border border-accent/25 bg-accent-soft px-2.5 py-1 text-[0.7rem] font-medium text-accent-dark">Superadmin</span>
                ) : (
                <select
                  aria-label={`Peran akun ${account.email}`}
                  className={cn(INPUT, "h-8 w-28")}
                  disabled={locked}
                  value={account.role === "admin" ? "admin" : "user"}
                  onChange={async (event) => {
                    await run(authClient.admin.setRole({ userId: account.id, role: event.target.value as "admin" | "user" }), "Peran akun diperbarui.");
                    await refresh();
                  }}
                >
                  <option value="user">Pengguna</option>
                  <option value="admin">Admin</option>
                </select>
                )}
                <Button variant="ghost" size="sm" disabled={locked} onClick={() => setResetId(resetId === account.id ? null : account.id)}>Atur kata sandi</Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={locked}
                  onClick={async () => {
                    await (account.banned
                      ? run(authClient.admin.unbanUser({ userId: account.id }), "Akun diaktifkan.")
                      : run(authClient.admin.banUser({ userId: account.id }), "Akun dinonaktifkan dan dikeluarkan."));
                    await refresh();
                  }}
                >
                  {account.banned ? "Aktifkan" : "Nonaktifkan"}
                </Button>
              </div>
            </div>
            {resetId === account.id ? (
              <form onSubmit={(event) => void resetPassword(event, account.id)} className="mt-2 flex gap-2">
                <input aria-label="Kata sandi baru" className={INPUT} required minLength={8} autoComplete="off" placeholder="Kata sandi baru" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} />
                <Button type="submit" size="sm">Simpan</Button>
              </form>
            ) : null}
          </div>
        );
      })}
    </Section>
  );
}

export function SettingsPage() {
  const navigate = useNavigate();
  const { data: session, isPending } = authClient.useSession();

  useEffect(() => {
    if (!isPending && !session) void navigate({ to: "/login", search: { next: "/settings" } });
  }, [isPending, session, navigate]);

  if (!session) return <div className="flex h-dvh items-center justify-center"><LoaderCircle className="h-5 w-5 animate-spin" /></div>;
  const { user } = session;
  return (
    <div className="paper-grain min-h-dvh">
      <header className="mx-auto flex max-w-2xl items-center justify-between px-5 py-5">
        <Brand />
        <PublicNav />
        <Link to="/" className="inline-flex items-center gap-1.5 text-[0.82rem] text-ink-soft hover:text-ink">
          <ArrowLeft className="h-4 w-4" /> Kembali ke daftar buku
        </Link>
      </header>
      <main className="mx-auto max-w-2xl space-y-5 px-5 pb-16">
        <h1 className="font-display text-[2.4rem] font-medium text-ink">Pengaturan</h1>
        <Profile name={user.name} email={user.email} />
        <Password />
        <TwoFactor enabled={user.twoFactorEnabled === true} />
        <Sessions currentToken={session.session.token} />
        {isAccountAdmin(user.role) ? <Accounts currentUserId={user.id} viewerRole={user.role ?? "user"} /> : null}
      </main>
    </div>
  );
}
