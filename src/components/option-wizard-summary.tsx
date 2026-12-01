import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

// Barra fina de progresso das etapas (uma marca por página)
export function StepProgress({ count, current, className }: { count: number; current: number; className?: string }) {
  return (
    <div className={cn("flex gap-1", className)} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className={cn("h-0.5 flex-1 rounded-full", i <= current ? "bg-neutral-950" : "bg-neutral-200")} />
      ))}
    </div>
  );
}

interface ChosenSummaryProps {
  items: { key: string; label: string; value: string }[];
  onJump: (key: string) => void;
  className?: string;
}

// Escolhas já feitas nas etapas anteriores; tocar volta para aquela etapa
export function ChosenSummary({ items, onJump, className }: ChosenSummaryProps) {
  if (items.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)} aria-label="Suas escolhas">
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          onClick={() => onJump(item.key)}
          title={`${item.label}: ${item.value} (tocar para alterar)`}
          className="flex min-w-0 max-w-full cursor-pointer items-center gap-1 rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-xs text-neutral-700 hover:border-neutral-950"
        >
          <Check className="h-3 w-3 shrink-0 text-neutral-950" aria-hidden />
          <span className="shrink-0 text-neutral-500">{item.label}:</span>
          <span className="truncate font-medium text-neutral-950">{item.value}</span>
        </button>
      ))}
    </div>
  );
}
