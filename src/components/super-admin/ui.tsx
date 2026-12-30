import Link from "next/link";
import { AlertTriangle, ArrowLeft, Loader2, RefreshCw, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const EMPTY_VALUE = "—";

// fetch sem rede lança TypeError e resposta sem JSON lança SyntaxError, ambos com texto em inglês.
export function errorText(error: unknown, fallback: string) {
  if (error instanceof TypeError || error instanceof SyntaxError) return fallback;
  return error instanceof Error && error.message ? error.message : fallback;
}

export function SuperAdminPage({ title, back = true, actions, children }: {
  title: string;
  back?: boolean;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      <div className="bg-white border-b border-[#E5E2DD]">
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between gap-3 h-16">
            <div className="flex min-w-0 items-center gap-4">
              {back && (
                <>
                  <Link
                    href="/super-admin"
                    aria-label="Voltar"
                    className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900 transition-colors"
                  >
                    <ArrowLeft className="w-5 h-5" />
                    <span className="text-sm font-medium hidden sm:block">Voltar</span>
                  </Link>
                  <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
                </>
              )}
              <h1 className="font-tomato text-base sm:text-lg font-bold text-gray-900">{title}</h1>
            </div>
            {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
          </div>
        </div>
      </div>
      <div className="max-w-[1920px] mx-auto px-4 sm:px-6 py-6 space-y-6">{children}</div>
    </div>
  );
}

export function RefreshButton({ onClick, loading }: { onClick: () => void; loading: boolean }) {
  return (
    <Button
      variant="outline"
      onClick={onClick}
      disabled={loading}
      aria-label="Atualizar"
      className="h-9 rounded-md border-[#E5E2DD] text-sm cursor-pointer"
    >
      <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
      <span className="hidden sm:inline">Atualizar</span>
    </Button>
  );
}

export function StatCard({ label, value, hint, icon: Icon, iconClass = "text-primary", valueClass = "text-gray-900" }: {
  label: string;
  value?: string | number;
  hint?: string;
  icon: LucideIcon;
  iconClass?: string;
  valueClass?: string;
}) {
  return (
    <Card className="gap-1 border-[#E5E2DD] p-4 sm:p-5">
      <div className="flex items-start gap-2 text-sm text-muted-foreground">
        <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", iconClass)} />
        <span className="min-w-0">{label}</span>
      </div>
      {value !== undefined && <p className={cn("text-2xl font-bold", valueClass)}>{value}</p>}
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    </Card>
  );
}

const TONES = {
  green: ["border-green-400 text-green-700", "bg-green-400"],
  amber: ["border-amber-400 text-amber-700", "bg-amber-400"],
  red: ["border-red-400 text-red-700", "bg-red-400"],
  blue: ["border-blue-400 text-blue-700", "bg-blue-400"],
  gray: ["border-gray-300 text-gray-700", "bg-gray-400"],
} as const;

export type Tone = keyof typeof TONES;

export function StatusTag({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  const [box, dot] = TONES[tone];
  return (
    <span className={cn("inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-md border bg-white px-2.5 py-1 text-sm font-semibold", box)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
      {children}
    </span>
  );
}

export function LoadingState() {
  return (
    <div role="status" aria-label="Carregando" className="flex justify-center py-12">
      <Loader2 className="h-10 w-10 animate-spin text-muted-foreground" />
    </div>
  );
}

export function EmptyState({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center text-sm font-medium text-muted-foreground">
      <Icon className="h-8 w-8" />
      <p>{children}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <AlertTriangle className="h-10 w-10 text-red-500" />
      <p className="text-sm text-red-500">{message}</p>
      <Button variant="outline" onClick={onRetry} className="h-9 rounded-md border-gray-300 text-sm cursor-pointer">
        Tentar de novo
      </Button>
    </div>
  );
}

// Caixa branca com título, igual à moldura da tabela de /admin/clientes.
export function Panel({ title, icon: Icon, action, children }: {
  title: string;
  icon: LucideIcon;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-md border border-[#E5E2DD] bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E2DD] px-4 py-3">
        <h2 className="flex items-center gap-2 font-tomato text-base font-semibold text-gray-900">
          <Icon className="h-4 w-4 shrink-0 text-primary" />
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

// Cartões do celular (lista larga vira cartão abaixo de xl).
export function MobileList({ children }: { children: React.ReactNode }) {
  return <ul className="grid gap-3 p-3 md:grid-cols-2 xl:hidden">{children}</ul>;
}

export function MobileCard({ title, tags, children, actions }: {
  title: React.ReactNode;
  tags?: React.ReactNode;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <li className="flex min-w-0 flex-col gap-3 rounded-md border border-[#E5E2DD] p-4">
      <p className="font-semibold text-gray-900 [overflow-wrap:anywhere]">{title}</p>
      {tags && <div className="flex flex-wrap gap-2">{tags}</div>}
      <dl className="divide-y divide-[#E5E2DD]">{children}</dl>
      {actions && <div className="mt-auto flex flex-wrap gap-2 [&>*]:h-11 [&>*]:flex-1">{actions}</div>}
    </li>
  );
}

export function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-gray-900 [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export const headClass = "font-semibold text-foreground py-3 text-sm";
export const rowClass = "border-b border-[#E5E2DD] hover:bg-[#FAF9F7]";
export const actionClass = "h-8 px-2.5 text-sm rounded-md border border-gray-300 cursor-pointer hover:bg-primary hover:text-white";
export const dangerActionClass = "h-8 px-2.5 text-sm rounded-md border border-gray-300 cursor-pointer hover:bg-red-600 hover:text-white";
