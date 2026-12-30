"use client";

import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { patchShop } from "@/services/super-admin-shops";
import { ShopDialog, type ShopDialogProps } from "./shop-dialog";
import type { Shop } from "./shop-forms";

export function BlockShopDialog({ shop, ...dialog }: ShopDialogProps & { shop: Shop }) {
  const [reason, setReason] = useState("");
  // Congela o estado de quando abriu: a lista pode recarregar por baixo
  const [{ name, blocked_at, approved_at }] = useState(shop.attributes);

  if (blocked_at) {
    return (
      <ShopDialog
        {...dialog}
        title={`Desbloquear ${name}?`}
        description={
          approved_at
            ? "Ela volta aprovada: catálogo, pedidos e login são liberados."
            : "Ela volta pendente: continua fechada até ser aprovada."
        }
        submitLabel="Desbloquear"
        successMessage="Loja desbloqueada"
        submit={() => patchShop(`${shop.id}/unblock`)}
      />
    );
  }

  return (
    <ShopDialog
      {...dialog}
      title={`Bloquear ${name}?`}
      description="Fecha catálogo, pedidos e login na hora. A loja só volta se você desbloquear."
      submitLabel="Bloquear"
      successMessage="Loja bloqueada"
      disabled={!reason.trim()}
      submit={() => patchShop(`${shop.id}/block`, { reason: reason.trim() })}
    >
      <div className="space-y-1.5">
        <Label htmlFor="blocked-reason">Motivo do bloqueio</Label>
        <Textarea
          id="blocked-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={300}
          required
          className="min-h-24 rounded-md border-[#E5E2DD]"
        />
        <p className="text-xs text-muted-foreground">Só aparece no super admin. {reason.length}/300</p>
      </div>
    </ShopDialog>
  );
}
