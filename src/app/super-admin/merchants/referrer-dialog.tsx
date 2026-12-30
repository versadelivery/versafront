"use client";

import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { patchShop } from "@/services/super-admin-shops";
import { ShopDialog, type ShopDialogProps } from "./shop-dialog";
import { referrerOptions, type Shop } from "./shop-forms";

export function ReferrerDialog({ shop, shops, ...dialog }: ShopDialogProps & { shop: Shop; shops: Shop[] }) {
  const [referrerId, setReferrerId] = useState("");
  const options = referrerOptions(shops, shop.attributes.id);

  return (
    <ShopDialog
      {...dialog}
      title={`Indicador de ${shop.attributes.name}`}
      description="Vale só para mensalidades geradas a partir de agora. Depois de salvar, não dá para trocar por aqui."
      submitLabel="Salvar"
      successMessage="Indicador adicionado"
      disabled={!referrerId}
      submit={() => patchShop(`${shop.id}/referrer`, { referrer_shop_id: Number(referrerId) })}
    >
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nenhuma loja aprovada disponível.</p>
      ) : (
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="referrer-shop">Loja indicadora</Label>
          <Select value={referrerId} onValueChange={setReferrerId}>
            <SelectTrigger id="referrer-shop" className="h-10 w-full min-w-0 rounded-md border-[#E5E2DD] cursor-pointer">
              <SelectValue placeholder="Escolha a loja" />
            </SelectTrigger>
            <SelectContent className="max-h-[50dvh] max-w-[calc(100vw-2rem)]">
              {options.map((option) => (
                <SelectItem key={option.id} value={String(option.id)} className="[overflow-wrap:anywhere]">
                  {option.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
    </ShopDialog>
  );
}
