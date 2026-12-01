import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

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
          className="flex min-w-0 max-w-full cursor-pointer items-center gap-1 rounded-full border border-[#E5E2DD] bg-[#FAF9F7] px-2.5 py-1 text-xs text-gray-700 hover:border-primary/40"
        >
          <Check className="h-3 w-3 shrink-0 text-primary" aria-hidden />
          <span className="shrink-0 text-gray-500">{item.label}:</span>
          <span className="truncate font-medium text-gray-900">{item.value}</span>
        </button>
      ))}
    </div>
  );
}
