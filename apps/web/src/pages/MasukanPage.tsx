import { PublicShell } from "./PublicShell";

export function MasukanPage() {
  return (
    <PublicShell title="Masukan" intro="Sampaikan saran, keluhan, atau temuan Anda tentang semai-tuai.">
      <iframe
        src="https://feedback.taratsa.id/s/cmxzqm99700yl01mn5h9fvhe4?embed=true"
        title="Formulir masukan"
        className="mt-8 h-[80dvh] w-full rounded-2xl border border-line bg-surface"
      />
    </PublicShell>
  );
}
