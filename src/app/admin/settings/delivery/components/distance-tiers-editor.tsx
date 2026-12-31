"use client";

import { AlertCircle, DollarSign, Gift, Info, Plus, Route, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { formatCurrencyInput } from "@/utils/format-price";
import { formatKm, newTierDraft, parseKm, TierDraft } from "@/lib/delivery-distance-tiers";

interface DistanceTiersEditorProps {
  drafts: TierDraft[];
  onChange: (drafts: TierDraft[]) => void;
  error?: string;
}

export function DistanceTiersEditor({ drafts, onChange, error }: DistanceTiersEditorProps) {
  const updateDraft = (key: string, patch: Partial<TierDraft>) => {
    onChange(drafts.map(draft => (draft.key === key ? { ...draft, ...patch } : draft)));
  };

  const addTier = () => {
    const bounded = drafts.slice(0, -1);
    const openEnded = drafts[drafts.length - 1];
    onChange([...bounded, newTierDraft(), openEnded]);
  };

  const removeTier = (key: string) => {
    if (drafts.length <= 1) return;
    onChange(drafts.filter(draft => draft.key !== key));
  };

  const minKmFor = (index: number): number => {
    let minKm = 0;
    for (let i = 0; i < index; i += 1) {
      minKm = parseKm(drafts[i].upToKm) ?? minKm;
    }
    return minKm;
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] p-4">
        <Route className="mt-0.5 h-4 w-4 flex-shrink-0 text-primary" />
        <p className="text-sm text-muted-foreground">
          Defina o valor cobrado por faixa de distância. Cada faixa começa onde a anterior
          termina e a distância limite pertence sempre à faixa seguinte: 3 km cai em
          &ldquo;3 a 5 km&rdquo;, não em &ldquo;0 a 3 km&rdquo;. Uma faixa com taxa gratuita própria
          usa o valor mínimo dela; as outras seguem a Taxa Gratuita geral, se estiver ligada.
        </p>
      </div>

      <div className="space-y-2">
        {drafts.map((draft, index) => {
          const isLast = index === drafts.length - 1;
          const minKm = minKmFor(index);

          return (
            <div key={draft.key} className="space-y-3 rounded-md border border-[#E5E2DD] p-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="sm:w-28">
                  <Label className="mb-1.5 block text-sm font-medium">De</Label>
                  <div className="flex h-10 items-center rounded-md border border-[#E5E2DD] bg-[#FAF9F7] px-3 text-sm text-muted-foreground">
                    {formatKm(minKm)} km
                  </div>
                </div>

                <div className="sm:w-36">
                  <Label className="mb-1.5 block text-sm font-medium">Até</Label>
                  <div className="relative">
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={draft.upToKm}
                      onChange={(event) =>
                        updateDraft(draft.key, {
                          upToKm: event.target.value.replace(/[^\d.,]/g, ""),
                        })
                      }
                      placeholder={isLast ? "Sem limite" : "Ex: 3"}
                      aria-label={`Até, faixa ${index + 1}`}
                      className="h-10 rounded-md border-[#E5E2DD] bg-white pr-10 text-sm"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                      km
                    </span>
                  </div>
                </div>

                <div className="flex-1">
                  <Label className="mb-1.5 flex items-center gap-2 text-sm font-medium">
                    <DollarSign className="h-3.5 w-3.5" />
                    Valor da entrega
                  </Label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                      R$
                    </span>
                    <Input
                      type="text"
                      inputMode="decimal"
                      value={draft.amount}
                      onChange={(event) =>
                        updateDraft(draft.key, { amount: formatCurrencyInput(event.target.value) })
                      }
                      placeholder="0,00"
                      className="h-10 rounded-md border-[#E5E2DD] bg-white pl-10 text-sm"
                    />
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => removeTier(draft.key)}
                  disabled={drafts.length <= 1}
                  aria-label="Remover faixa"
                  className="h-10 w-10 cursor-pointer rounded-md border border-gray-300 hover:bg-red-600 hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5 text-red-500" />
                </Button>
              </div>

              <div className="flex flex-col gap-3 border-t border-[#E5E2DD] pt-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-h-10 items-center gap-3">
                  <Switch
                    id={`free-${draft.key}`}
                    checked={draft.hasFreeDelivery}
                    onCheckedChange={(checked) => updateDraft(draft.key, { hasFreeDelivery: checked })}
                  />
                  <Label htmlFor={`free-${draft.key}`} className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                    <Gift className="h-3.5 w-3.5 flex-shrink-0 text-primary" />
                    Taxa gratuita nesta faixa
                  </Label>
                </div>
                {draft.hasFreeDelivery && (
                  <div className="flex items-center gap-2">
                    <Label htmlFor={`free-min-${draft.key}`} className="text-sm text-muted-foreground">
                      Pedido a partir de
                    </Label>
                    <div className="relative min-w-0 flex-1 sm:w-36 sm:flex-none">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                        R$
                      </span>
                      <Input
                        id={`free-min-${draft.key}`}
                        type="text"
                        inputMode="decimal"
                        value={draft.freeDeliveryThreshold}
                        onChange={(event) =>
                          updateDraft(draft.key, { freeDeliveryThreshold: formatCurrencyInput(event.target.value) })
                        }
                        placeholder="Ex: 50,00"
                        className="h-10 rounded-md border-[#E5E2DD] bg-white pl-10 text-sm"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <p className="flex items-center gap-1 text-sm text-red-600">
          <AlertCircle className="h-3.5 w-3.5" />
          {error}
        </p>
      )}

      <Button
        variant="outline"
        onClick={addTier}
        className="h-10 cursor-pointer gap-2 rounded-md border border-gray-300 hover:bg-[#FAF9F7]"
      >
        <Plus className="h-4 w-4" />
        Adicionar faixa
      </Button>

      <p className="flex items-start gap-1.5 text-sm text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
        A distância é calculada pela rota entre a loja e o endereço confirmado pelo cliente,
        não em linha reta.
      </p>
    </div>
  );
}
