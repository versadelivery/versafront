import { Loader2 } from "lucide-react";
import type { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { cn } from "@/lib/utils";

interface BarcodeScannerStatusProps {
  scanner: ReturnType<typeof useBarcodeScanner>;
  // Texto do estado "pronto" (cada tela explica o que a bipada faz ali)
  readyText?: string;
  // Catálogo ainda carregando: o leitor existe, mas uma bipada agora cairia em "carregando"
  loading?: boolean;
}

// Faixa de estado do leitor: pronto quando o campo está em foco; senão vira botão para devolver o foco (ou F2).
// Os três estados ocupam a mesma célula da grade (os outros ficam invisíveis), então a faixa tem sempre a altura
// do maior, em qualquer largura e texto: se crescesse ao perder o foco, a tela andaria no meio do clique.
export function BarcodeScannerStatus({ scanner, readyText = "Leitor pronto: bipe para adicionar.", loading = false }: BarcodeScannerStatusProps) {
  const ready = !loading && scanner.hasFocus;
  const lost = !loading && !scanner.hasFocus;
  const cell = "col-start-1 row-start-1 flex min-h-10 items-center gap-2 text-sm font-medium";

  return (
    <div className="grid" aria-live="polite">
      <p className={cn(cell, "text-muted-foreground", !loading && "invisible")}>
        <Loader2 aria-hidden className={cn("h-3.5 w-3.5 shrink-0", loading && "animate-spin")} />
        Carregando o catálogo para o leitor...
      </p>
      <p className={cn(cell, "text-primary", !ready && "invisible")}>
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-primary" />
        {readyText}
      </p>
      <button
        type="button"
        onClick={scanner.focusInput}
        className={cn(
          cell,
          "w-full cursor-pointer rounded-md border border-[#E5E2DD] bg-[#FAF9F7] px-3 py-2 text-left text-gray-900 transition-colors hover:border-primary/40 hover:bg-white",
          !lost && "invisible",
        )}
      >
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-gray-300" />
        <span className="flex-1">
          <span className="sm:hidden">Toque para voltar o leitor</span>
          <span className="hidden sm:inline">Clique aqui para o leitor voltar a funcionar.</span>
        </span>
        <kbd className="hidden rounded border border-[#E5E2DD] bg-white px-1.5 py-0.5 text-xs font-normal text-muted-foreground sm:inline-block">F2</kbd>
      </button>
    </div>
  );
}
