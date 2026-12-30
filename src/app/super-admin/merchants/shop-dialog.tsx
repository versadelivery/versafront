"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { errorText } from "@/components/super-admin/ui";
import { cn } from "@/lib/utils";

export interface ShopDialogProps {
  onClose: () => void;
  onSaved: () => void;
}

// Moldura das janelas da lista: trava salvar e fechar durante o envio; no erro fica aberta com o digitado.
export function ShopDialog({
  title,
  description,
  submitLabel,
  successMessage,
  disabled,
  className,
  submit,
  onClose,
  onSaved,
  children,
}: ShopDialogProps & {
  title: string;
  description?: React.ReactNode;
  submitLabel: string;
  successMessage: string;
  disabled?: boolean;
  className?: string;
  // null = o formulário tem erro e nada é enviado
  submit: () => Promise<unknown> | null;
  children?: React.ReactNode;
}) {
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const request = submit();
    if (!request) return;
    setSaving(true);
    try {
      await request;
      toast.success(successMessage);
      onClose();
      onSaved();
    } catch (error) {
      toast.error(errorText(error, "Não foi possível salvar"));
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent
        className={cn("max-h-[90dvh] overflow-y-auto [overflow-wrap:anywhere]", className)}
        {...(description ? {} : { "aria-describedby": undefined })}
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form noValidate onSubmit={handleSubmit} className="min-w-0 space-y-4">
          {children}
          <DialogFooter>
            <Button type="button" variant="outline" className="h-10 cursor-pointer" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" className="h-10 cursor-pointer" disabled={saving || disabled}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
