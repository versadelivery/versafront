"use client";

import { useCatalogComplement } from "@/hooks/useCatalogComplement";
import { Button } from "@/components/ui/button";
import { Plus, Edit2, Trash2, ListChecks, Loader2, Copy } from "lucide-react";
import { useState } from "react";
import { DeleteConfirmation } from "@/components/ui/delete-confirmation";
import { ComplementGroupModal } from "./complement-group-modal";

export function ComplementManagement() {
  const { complementGroups, isLoading, deleteComplementGroup, isDeleting, duplicateComplementGroup, isDuplicating, duplicatingId } = useCatalogComplement();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [groupIdToDelete, setGroupIdToDelete] = useState<string | null>(null);

  const handleEdit = (id: string) => {
    setEditingGroupId(id);
    setIsModalOpen(true);
  };

  const handleCreate = () => {
    setEditingGroupId(null);
    setIsModalOpen(true);
  };

  const handleDeleteClick = (id: string) => {
    setGroupIdToDelete(id);
    setIsDeleteOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (groupIdToDelete) {
      await deleteComplementGroup(groupIdToDelete);
      setIsDeleteOpen(false);
      setGroupIdToDelete(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-12 gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Carregando adicionais...</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-tomato text-lg font-semibold">Adicionais Compartilhados</h2>
          <p className="text-sm text-muted-foreground">
            Gerencie listas de adicionais que podem ser vinculadas a múltiplos itens.
          </p>
        </div>
        <Button onClick={handleCreate} className="gap-2 border border-gray-300 cursor-pointer">
          <Plus className="h-4 w-4" />
          Nova Lista
        </Button>
      </div>

      {complementGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 gap-4 bg-white rounded-md border border-dashed border-[#E5E2DD]">
          <ListChecks className="h-10 w-10 text-muted-foreground" />
          <h3 className="font-tomato text-base font-semibold">Nenhuma lista encontrada</h3>
          <p className="text-sm text-muted-foreground text-center max-w-xs">
            Crie sua primeira lista de adicionais (ex: Adicionais de Hambúrguer) para começar.
          </p>
          <Button onClick={handleCreate} variant="outline" className="gap-2 border border-gray-300 cursor-pointer">
            <Plus className="h-4 w-4" />
            Criar Primeira Lista
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {complementGroups.map((group: any) => {
            const options = Array.isArray(group.attributes?.options) ? group.attributes.options : [];
            const isDuplicatingThis = duplicatingId === group.id;
            return (
              <div key={group.id} className="bg-white p-4 rounded-md border border-[#E5E2DD] hover:border-primary/40 transition-colors">
                <div className="flex justify-between items-start gap-2 mb-3">
                  <h3 className="font-tomato font-semibold text-base truncate min-w-0 flex-1">{group.attributes.name}</h3>
                  <div className="flex gap-1 shrink-0">
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground cursor-pointer" aria-label="Editar lista" title="Editar lista" onClick={() => handleEdit(group.id)}>
                      <Edit2 className="h-4 w-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground cursor-pointer" aria-label="Duplicar lista" title="Duplicar lista (com todas as opções)" disabled={isDuplicating} onClick={() => duplicateComplementGroup(group.id)}>
                      {isDuplicatingThis ? <Loader2 className="h-4 w-4 animate-spin" /> : <Copy className="h-4 w-4" />}
                    </Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive cursor-pointer" aria-label="Excluir lista" title="Excluir lista" onClick={() => handleDeleteClick(group.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <div className="space-y-1">
                  {options.slice(0, 3).map((option: any) => {
                    const price = Number(option.price) || 0;
                    return (
                      <div key={option.id} className="text-xs text-muted-foreground flex justify-between gap-2">
                        <span className="truncate">• {option.name}</span>
                        {price > 0 && <span className="shrink-0">+ R$ {price.toFixed(2).replace('.', ',')}</span>}
                      </div>
                    );
                  })}
                  {options.length > 3 && (
                    <p className="text-[10px] text-primary font-medium mt-1">
                      + {options.length - 3} outras opções
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ComplementGroupModal
        isOpen={isModalOpen}
        onOpenChange={setIsModalOpen}
        groupId={editingGroupId}
      />

      <DeleteConfirmation
        isOpen={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        onConfirm={handleConfirmDelete}
        isLoading={isDeleting}
        type="lista de adicionais"
      />
    </div>
  );
}
