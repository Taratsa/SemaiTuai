import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowRight, Eye, EyeOff, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Brand, BrandMark } from "../components/Brand";
import { Button } from "../components/Button";
import { SkipLink } from "../components/SkipLink";
import { Turnstile } from "../components/Turnstile";
import { authClient } from "../lib/auth-client";
import { useDocumentTitle } from "../lib/use-document-title";

const FEATURES = [
  {
    n: "01",
    title: "Pindaian di samping naskah",
    body: "Halaman sumber tetap terlihat saat Anda menggarap bab.",
  },
  {
    n: "02",
    title: "Markdown yang dapat diandalkan",
    body: "Setiap suntingan tersimpan sebagai revisi Markdown baku, tidak terkunci dalam JSON editor.",
  },
  {
    n: "03",
    title: "EPUB yang lolos pemeriksaan",
    body: "Pandoc mengemas buku; EPUBCheck memeriksanya sebelum Anda unduh.",
  },
];

function safeNext(value: unknown): string | undefined {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : undefined;
}

const inputClass =
  "h-11 w-full rounded-lg border border-line-strong bg-surface px-3.5 text-sm text-ink placeholder:text-muted transition-[border-color,box-shadow] focus:border-accent focus:ring-2 focus:ring-accent/15 focus:outline-none";

export function AuthPage() {
  useDocumentTitle("Masuk — semai-tuai");
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { next?: unknown };
  const next = safeNext(search.next);
  const { data: session, refetch } = authClient.useSession();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const [secondStep, setSecondStep] = useState(false);
  const [code, setCode] = useState("");
  const [useBackup, setUseBackup] = useState(false);

  async function onVerify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = useBackup
        ? await authClient.twoFactor.verifyBackupCode({ code: code.trim() })
        : await authClient.twoFactor.verifyTotp({ code: code.trim() });
      if (result.error) {
        setError(result.error.message ?? "Kode tersebut tidak berlaku.");
        return;
      }
      await refetch();
      void navigate({ to: next ?? "/" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Terjadi kesalahan. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    if (session?.user && !submitting) {
      void navigate({ to: next ?? "/" });
    }
  }, [session, submitting, next, navigate]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await authClient.signIn.email(
        { email, password },
        { headers: { "X-Turnstile-Token": turnstileToken ?? "" } },
      );

      if (result.error) {
        setError(result.error.message ?? "Gagal masuk.");
        return;
      }
      if (result.data && "twoFactorRedirect" in result.data) {
        setSecondStep(true);
        return;
      }
      await refetch();
      toast.success("Selamat datang kembali.");
      void navigate({ to: next ?? "/" });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Terjadi kesalahan. Silakan coba lagi.");
    } finally {
      setSubmitting(false);
      setAttempt((value) => value + 1);
    }
  }

  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[1.04fr_0.96fr]">
      <SkipLink />
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-ink px-12 py-12 text-paper lg:flex xl:px-16 xl:py-14">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            backgroundImage:
              "radial-gradient(circle at 15% 12%, rgba(180,70,34,0.38), transparent 36%), radial-gradient(circle at 92% 88%, rgba(60,90,72,0.36), transparent 42%)",
          }}
        />
        <svg
          viewBox="0 0 520 360"
          aria-hidden="true"
          className="pointer-events-none absolute right-[-90px] bottom-[120px] w-[560px] max-w-none opacity-[0.11]"
        >
          <g fill="none" stroke="#fffdf8" strokeWidth="1.2">
            <path d="M30 40h230a40 40 0 0 1 40 40v260H70a40 40 0 0 1-40-40V40Z" />
            <path d="M300 80h190a30 30 0 0 1 30 30v230H330a30 30 0 0 1-30-30V80Z" />
            <path d="M68 70v240" stroke="#b44622" strokeWidth="5" />
            {Array.from({ length: 9 }).map((_, index) => (
              <path key={index} d={`M96 ${108 + index * 24}h160M96 ${118 + index * 24}h${index % 3 === 0 ? 110 : 150}`} />
            ))}
          </g>
        </svg>

        <div className="relative flex items-center gap-2.5">
          <BrandMark className="h-10 w-10" />
          <div>
            <div className="font-display text-[1.55rem] leading-none font-semibold tracking-[-0.02em] text-paper">
              semai-tuai
            </div>
            <div className="mt-1.5 font-mono text-[0.64rem] tracking-[0.18em] text-paper/70 uppercase">
              PDF pindaian → EPUB
            </div>
          </div>
        </div>

        <div className="relative max-w-[31rem]">
          <div className="mb-6 flex items-center gap-3 font-mono text-[0.68rem] tracking-[0.18em] text-paper/70 uppercase">
            <span className="h-px w-8 bg-accent" />
            Penerbitan kolaboratif
          </div>
          <p className="font-display text-[clamp(2.8rem,4.5vw,4.35rem)] leading-[0.98] font-medium tracking-[-0.03em] text-paper">
            Halaman pindaian masuk.
            <br />
            <em className="text-[#e9b59c]">Buku</em> jadi keluar.
          </p>
          <p className="mt-6 max-w-md text-[0.95rem] leading-relaxed text-paper/75">
            Tempat yang tenang dan fokus untuk mengubah tumpukan pindaian PDF menjadi EPUB yang rapi — bab demi
            bab, bersama-sama.
          </p>
        </div>

        <div className="relative grid gap-0 border-t border-paper/14">
          {FEATURES.map((feature) => (
            <div key={feature.n} className="grid grid-cols-[2.2rem_1fr] gap-4 border-b border-paper/10 py-3.5">
              <span className="font-mono text-[0.66rem] tracking-[0.12em] text-[#e9b59c]/80">{feature.n}</span>
              <div>
                <div className="text-[0.86rem] font-medium text-paper/90">{feature.title}</div>
                <div className="mt-0.5 text-[0.78rem] leading-relaxed text-paper/70">{feature.body}</div>
              </div>
            </div>
          ))}
        </div>
      </aside>

      <main id="main-content" tabIndex={-1} className="paper-grain relative flex flex-col px-6 py-8 sm:px-10 lg:px-14 lg:py-12 xl:px-20">
        <div className="lg:hidden">
          <Brand />
        </div>

        <div className="mx-auto flex w-full max-w-[25rem] flex-1 flex-col justify-center py-12">
          <div className="rule-label mb-3">Selamat datang kembali</div>
          <h1 className="font-display text-[2.45rem] leading-[1.02] font-medium tracking-[-0.025em] text-ink">
            {secondStep ? "Satu langkah lagi." : "Lanjutkan pekerjaan Anda."}
          </h1>
          <p className="mt-3 text-[0.92rem] leading-relaxed text-ink-soft">
            Masuk untuk terus menyunting, meninjau, dan membuat buku.
          </p>

          {secondStep ? (
            <form onSubmit={onVerify} className="mt-8 space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-[0.78rem] font-medium text-ink-soft">{useBackup ? "Kode cadangan" : "Kode 6 digit dari aplikasi autentikator"}</span>
                <input autoFocus required className={inputClass} name="code" autoComplete="one-time-code" inputMode={useBackup ? "text" : "numeric"} value={code} onChange={(event) => setCode(event.target.value)} />
              </label>
              {error ? <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[0.82rem] text-red-800">{error}</div> : null}
              <Button type="submit" size="lg" className="w-full" disabled={submitting}>Verifikasi</Button>
              <Button variant="ghost" className="w-full" onClick={() => { setUseBackup((value) => !value); setCode(""); setError(null); }}>
                {useBackup ? "Gunakan aplikasi autentikator" : "Gunakan kode cadangan"}
              </Button>
            </form>
          ) : (
          <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate={false}>
            <label className="block">
              <span className="mb-1.5 block text-[0.78rem] font-medium tracking-wide text-ink-soft">Email</span>
              <input
                className={inputClass}
                name="email"
                type="email"
                autoComplete="email"
                placeholder="anda@studio.id"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>

            <label className="block">
              <span className="mb-1.5 block text-[0.78rem] font-medium tracking-wide text-ink-soft">Kata sandi</span>
              <span className="relative block">
                <input
                  className={`${inputClass} pr-11`}
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Kata sandi Anda"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  minLength={8}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                  aria-pressed={showPassword}
                  className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:bg-paper hover:text-ink"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </span>
            </label>

            {error ? (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-[0.82rem] leading-relaxed text-red-800">
                {error}
              </div>
            ) : null}

            <Turnstile key={attempt} action="login" onToken={setTurnstileToken} />

            <Button type="submit" size="lg" className="mt-2 w-full" disabled={submitting || turnstileToken === null}>
              {submitting ? (
                <LoaderCircle className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              {submitting ? "Sedang masuk…" : "Masuk"}
            </Button>
          </form>
          )}

          <p className="mt-6 text-center text-[0.85rem] text-ink-soft">
            Ingin punya akun? Hubungi <a className="font-medium text-accent-dark underline" href="mailto:redaksi@taratsa.id">redaksi@taratsa.id</a>.
          </p>

          <div className="mt-10 flex items-center gap-3 text-[0.72rem] text-muted" aria-hidden="true">
            <span className="h-px flex-1 bg-line" />
            <span>Markdown masuk. EPUB 3 keluar.</span>
            <span className="h-px flex-1 bg-line" />
          </div>
        </div>
      </main>
    </div>
  );
}
