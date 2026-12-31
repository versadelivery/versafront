"use client";

import { AlertTriangle, ShoppingCart } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

interface SwitchShopDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentShopName: string;
  targetShopName?: string | null;
  itemCount: number;
  onConfirm: () => void;
}

export function SwitchShopDialog({
  open,
  onOpenChange,
  currentShopName,
  targetShopName,
  itemCount,
  onConfirm,
}: SwitchShopDialogProps) {
  const itemsLabel = itemCount === 1 ? "1 item" : `${itemCount} itens`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-white border border-[#E5E2DD]" data-testid="switch-shop-dialog">
        <DialogHeader>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center flex-shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
            </div>
            <DialogTitle className="font-tomato text-lg font-bold text-gray-900">
              Trocar de loja?
            </DialogTitle>
          </div>
          <DialogDescription className="text-sm text-gray-600 leading-relaxed pt-1">
            {targetShopName ? (
              <>
                Seu carrinho atual pertence à loja{" "}
                <strong className="text-gray-900">{currentShopName}</strong> ({itemsLabel}). Ao
                escolher <strong className="text-gray-900">{targetShopName}</strong>, o carrinho da
                loja anterior será <strong className="text-gray-900">esvaziado</strong>.
              </>
            ) : (
              <>
                Seu carrinho atual pertence à loja{" "}
                <strong className="text-gray-900">{currentShopName}</strong> ({itemsLabel}). Ao
                trocar de loja, o carrinho atual será{" "}
                <strong className="text-gray-900">esvaziado</strong>.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-md bg-[#FAF9F7] border border-[#E5E2DD] px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-gray-600">
          <ShoppingCart className="w-4 h-4 text-gray-400 flex-shrink-0" />
          <span>Cada unidade possui cardápio, estoque e taxas de entrega próprios.</span>
        </div>

        <DialogFooter className="gap-2 sm:gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="border-[#E5E2DD] cursor-pointer"
          >
            Manter carrinho
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            className="bg-primary hover:bg-primary/90 text-white cursor-pointer"
            data-testid="confirm-switch-shop"
          >
            Limpar carrinho e trocar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
