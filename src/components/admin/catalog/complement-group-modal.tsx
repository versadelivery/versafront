"use client";

import { useCatalogComplement } from "@/hooks/useCatalogComplement";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { OptionsEditor, StepOption, newOption } from "./steps-editor";

interface ComplementGroupModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  groupId?: string | null;
}

export function ComplementGroupModal({ isOpen, onOpenChange, groupId }: ComplementGroupModalProps) {
  const { complementGroups, createComplementGroupAsync, isCreating, updateComplementGroupAsync, isUpdating } = useCatalogComplement();
  const [name, setName] = useState("");
  const [options, setOptions] = useState<StepOption[]>(() => [newOption()]);
  // Opções existentes que o usuário removeu: vão para a API com _destroy ao salvar
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  // Preenche uma vez por abertura: refetch em segundo plano não pode apagar o que a pessoa está editando
  const populatedFor = useRef<string | null>(null);

  const isEditing = !!groupId;
  const isLoading = isCreating || isUpdating;

  useEffect(() => {
    if (!isOpen) {
      populatedFor.current = null;
      return;
    }
    const key = groupId ?? "new";
    if (populatedFor.current === key) return;

    if (groupId) {
      const group = complementGroups.find((g: any) => g.id === groupId);
      if (!group) return; // espera a lista carregar
      setName(group.attributes.name);
      setOptions(
        group.attributes.options.length
          ? group.attributes.options.map((o: any) => newOption(o.name, Number(o.price).toFixed(2).replace(".", ","), o.id))
          : [newOption()]
      );
    } else {
      setName("");
      setOptions([newOption()]);
    }
    setRemovedIds([]);
    populatedFor.current = key;
  }, [isOpen, groupId, complementGroups]);

  const handleOptionsChange = (next: StepOption[]) => {
    const gone = options.filter((o) => o.id && !next.some((n) => n.uid === o.uid)).map((o) => o.id as string);
    if (gone.length) setRemovedIds((prev) => [...prev, ...gone]);
    setOptions(next);
  };

  const handleSubmit = async () => {
    // position = ordem em que aparece na tela (1..n), para a lista não embaralhar ao salvar/duplicar
    let position = 0;
    const kept = options
      .filter((o) => o.name.trim() !== "")
      .map((o) => ({
        ...(o.id && { id: o.id }),
        name: o.name.trim(),
        price: parseFloat(o.price.replace(",", ".")) || 0,
        position: ++position,
      }));
    // existente que ficou com o nome vazio também sai da lista
    const emptied = options.filter((o) => o.id && o.name.trim() === "").map((o) => o.id as string);
    const destroyed = [...removedIds, ...emptied].map((id) => ({ id, _destroy: true }));

    const data = { name, catalog_complement_options_attributes: [...kept, ...destroyed] };

    try {
      if (isEditing) {
        await updateComplementGroupAsync({ id: groupId!, data });
      } else {
        await createComplementGroupAsync(data);
      }
      onOpenChange(false);
    } catch {
      // o hook já mostra o erro; mantém a janela aberta para não perder o que foi digitado
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1rem)] sm:max-w-[720px] p-0 overflow-hidden flex flex-col max-h-[calc(100dvh-1rem)]">
        <DialogHeader className="min-w-0 px-4 sm:px-6 pt-5 sm:pt-6 pb-4 border-b">
          <DialogTitle className="font-tomato">{isEditing ? "Editar Lista" : "Nova Lista de Adicionais"}</DialogTitle>
          <DialogDescription>
            Configure o nome da lista e suas opções. Arraste pela alça para reordenar.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 sm:px-6 py-4 space-y-5">
          <div className="space-y-1.5">
            <label className="text-sm font-medium">Nome da Lista *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Adicionais de Hambúrguer"
              className="h-11 text-base"
            />
          </div>

          <OptionsEditor options={options} onChange={handleOptionsChange} minOptions={0} label="Opções" addLabel="Nova opção" />
        </div>

        <div className="px-4 sm:px-6 py-4 border-t flex justify-end gap-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSubmit} disabled={isLoading || !name.trim()}>
            {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {isEditing ? "Salvar Alterações" : "Criar Lista"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
