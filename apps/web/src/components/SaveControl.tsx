import { AlertTriangle, Check, LoaderCircle, Save } from "lucide-react";
import { cn } from "../lib/utils";
import { Button } from "./Button";

const clock = new Intl.DateTimeFormat("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function SaveControl({ tone, label, at, onSave, action = "Simpan" }: {
  tone: "ok" | "pending" | "busy" | "error";
  label: string;
  at?: string | null;
  onSave: () => void;
  action?: string;
}) {
  const Icon = tone === "ok" ? Check : tone === "busy" ? LoaderCircle : AlertTriangle;
  return (
    <div className="flex items-center gap-2">
      <span
        role="status"
        className={cn(
          "inline-flex items-center gap-1 text-[0.72rem] font-medium",
          tone === "ok" && "text-moss",
          (tone === "pending" || tone === "busy") && "text-ink-soft",
          tone === "error" && "text-red-800",
        )}
      >
        <Icon className={cn("h-3.5 w-3.5 shrink-0", tone === "busy" && "animate-spin")} />
        {label}
        {at && tone === "ok" ? ` ${clock.format(new Date(at))}` : null}
      </span>
      <Button size="sm" variant={tone === "ok" ? "outline" : "primary"} onClick={onSave} title={`${action} (Ctrl+S)`}>
        <Save className="h-3.5 w-3.5" /> {action}
      </Button>
    </div>
  );
}
