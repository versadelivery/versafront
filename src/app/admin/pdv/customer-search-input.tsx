"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Customer, customerService } from "@/app/admin/clientes/services/customerService";

interface CustomerSearchInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSelect: (customer: Customer) => void;
  placeholder: string;
  // Só busca quando há texto suficiente: telefone conta dígitos, nome conta letras
  mode: "phone" | "name";
  hasError?: boolean;
  inputMode?: "tel" | "text";
  maxLength?: number;
  // Telefone completo que bate com um único cliente já o escolhe, sem tocar na lista
  autoSelectExact?: boolean;
}

// Lista os primeiros clientes já ao focar o campo vazio e filtra conforme digita; a API devolve no máximo 20
const MIN_CHARS = { phone: 0, name: 0 } as const;
const MAX_RESULTS = 20;
// Cliente recém-cadastrado precisa aparecer: o cache expira rápido
const CACHE_MS = 30_000;

const formatCellphone = (digits: string) =>
  digits.length > 10
    ? `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
    : `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;

// Campo de texto com lupa que pesquisa clientes da loja e lista os resultados para escolher.
export function CustomerSearchInput({
  id,
  value,
  onChange,
  onSelect,
  placeholder,
  mode,
  hasError,
  inputMode,
  maxLength,
  autoSelectExact,
}: CustomerSearchInputProps) {
  const [results, setResults] = useState<Customer[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const requestRef = useRef(0);
  // Última busca: se trouxe TUDO (menos que o limite) e o novo termo só a estende, filtra aqui sem ir à API
  const lastRef = useRef<{ term: string; list: Customer[]; complete: boolean; at: number } | null>(null);
  // Termos já buscados (voltar com backspace não repete a chamada)
  const cacheRef = useRef<Map<string, { list: Customer[]; at: number }>>(new Map());
  const abortRef = useRef<AbortController | null>(null);
  // A busca é assíncrona: usa sempre o callback mais recente, não o do momento da digitação
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const wrapperRef = useRef<HTMLDivElement>(null);

  const query = mode === "phone" ? value.replace(/\D/g, "") : value.trim();

  const matches = (c: Customer, term: string) =>
    mode === "phone"
      ? c.attributes.cellphone.replace(/\D/g, "").includes(term)
      : c.attributes.name.toLowerCase().includes(term.toLowerCase());

  // Resposta pronta (cache ou filtro local) ou null quando precisa ir à API
  const instant = (term: string): Customer[] | null => {
    const cached = cacheRef.current.get(term);
    if (cached && Date.now() - cached.at < CACHE_MS) return cached.list;
    const last = lastRef.current;
    if (last?.complete && Date.now() - last.at < CACHE_MS && term.startsWith(last.term)) return last.list.filter((c) => matches(c, term));
    return null;
  };

  const runSearch = async (term: string, silent = false) => {
    const requestId = ++requestRef.current;
    abortRef.current?.abort();
    let list = instant(term);
    if (!list) {
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      try {
        const response = await customerService.searchCustomers(term, controller.signal);
        if (requestId !== requestRef.current) return;
        list = response.data;
        cacheRef.current.set(term, { list, at: Date.now() });
        lastRef.current = { term, list, complete: list.length < MAX_RESULTS, at: Date.now() };
      } catch {
        if (requestId !== requestRef.current || controller.signal.aborted) return;
        setResults([]);
        setLoading(false);
        return;
      }
    }
    setLoading(false);
    setResults(list);
    setActive(-1);
    if (silent) return;
    const exact = list.filter((c) => c.attributes.cellphone.replace(/\D/g, "") === term);
    if (autoSelectExact && term.length >= 10 && exact.length === 1) {
      onSelectRef.current(exact[0]);
      setOpen(false);
      return;
    }
    setOpen(true);
  };

  // Já deixa a lista inicial carregada ao montar: ao focar o campo vazio ela aparece na hora
  useEffect(() => {
    if (!value) void runSearch("", true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  // A busca nasce da digitação do usuário, não de valores preenchidos ao escolher um cliente
  const handleChange = (next: string) => {
    onChange(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    const term = mode === "phone" ? next.replace(/\D/g, "") : next.trim();
    if (term.length < MIN_CHARS[mode]) {
      requestRef.current++;
      setResults(null);
      setOpen(false);
      setLoading(false);
      return;
    }
    // Abre já com "Buscando…" enquanto a resposta não chega
    setOpen(true);
    timerRef.current = setTimeout(() => runSearch(term), instant(term) ? 0 : 250);
  };

  useEffect(() => {
    const onClickOutside = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const handleSelect = (customer: Customer) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setOpen(false);
    onSelectRef.current(customer);
  };

  return (
    <div ref={wrapperRef} className="relative">
      <div className="flex gap-2">
        <Input
          id={id}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={() => {
            if (results) setOpen(true);
            else if (query.length >= MIN_CHARS[mode]) runSearch(query);
          }}
          onKeyDown={(e) => {
            const list = results ?? [];
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              if (!open || list.length === 0) return;
              e.preventDefault();
              setActive((i) => (e.key === "ArrowDown" ? (i + 1) % list.length : (i <= 0 ? list.length - 1 : i - 1)));
            } else if (e.key === "Escape") {
              setOpen(false);
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (open && active >= 0 && list[active]) handleSelect(list[active]);
              else if (query.length >= MIN_CHARS[mode]) runSearch(query);
            }
          }}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${id}-opt-${active}` : undefined}
          placeholder={placeholder}
          inputMode={inputMode}
          maxLength={maxLength}
          autoComplete="off"
          aria-invalid={hasError || undefined}
          className={cn("h-11", hasError && "border-red-500 focus-visible:ring-red-500")}
        />
        <Button
          type="button"
          variant="outline"
          aria-label={mode === "phone" ? "Buscar cliente pelo telefone" : "Buscar cliente pelo nome"}
          disabled={query.length < MIN_CHARS[mode] || loading}
          onClick={() => runSearch(query)}
          className="h-11 w-11 shrink-0 cursor-pointer border-input p-0"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
        </Button>
      </div>

      {open && (loading || results) && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-h-[min(16rem,40svh)] overflow-y-auto overscroll-contain rounded-md border border-input bg-white shadow-lg"
        >
          {loading && !results ? (
            <li className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Buscando…</li>
          ) : results && results.length === 0 ? (
            <li className="px-3 py-3 text-sm text-muted-foreground" data-testid="customer-no-results">
              Nenhum cliente encontrado. Preencha os dados: o cliente é cadastrado ao finalizar o pedido.
            </li>
          ) : (
            results!.map((customer, idx) => (
              <li key={customer.id} id={`${id}-opt-${idx}`} role="option" aria-selected={idx === active}>
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(customer)}
                  className={cn("flex min-h-12 w-full cursor-pointer flex-col items-start justify-center px-3 py-2 text-left hover:bg-secondary", idx === active && "bg-secondary")}
                >
                  <span className="text-sm font-medium text-gray-900">{customer.attributes.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatCellphone(customer.attributes.cellphone.replace(/\D/g, ""))}
                    {customer.attributes.orders_count > 0 &&
                      ` · ${customer.attributes.orders_count} ${customer.attributes.orders_count === 1 ? "pedido" : "pedidos"}`}
                  </span>
                </button>
              </li>
            ))
          )}
          {results && results.length >= MAX_RESULTS && (
            <li className="border-t border-input px-3 py-2 text-xs text-muted-foreground">Mostrando {MAX_RESULTS} resultados. Continue digitando para refinar.</li>
          )}
        </ul>
      )}
    </div>
  );
}
