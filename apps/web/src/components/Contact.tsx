export const ACCOUNT_CONTACT = "redaksi@taratsa.id";

export function AccountContact({ className }: { className?: string }) {
  return (
    <p className={className}>
      Ingin punya akun? Kirim surel ke{" "}
      <a href={`mailto:${ACCOUNT_CONTACT}?subject=Permintaan%20akun%20semai-tuai`} className="font-medium text-accent-dark underline underline-offset-4">
        {ACCOUNT_CONTACT}
      </a>
      .
    </p>
  );
}
