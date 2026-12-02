import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
    getCatalogComplementGroups,
    createCatalogComplementGroup,
    updateCatalogComplementGroup,
    deleteCatalogComplementGroup,
    duplicateCatalogComplementGroup
} from "@/api/requests/catalog_complement/requests";
import { toast } from "sonner";
import { getApiErrorMessage } from "@/utils/api-error";

export const useCatalogComplement = () => {
    const queryClient = useQueryClient();

    const { data: complementGroups, isLoading } = useQuery({
        queryKey: ["catalog-complement-groups"],
        queryFn: getCatalogComplementGroups,
    });

    const createComplementGroupMutation = useMutation({
        mutationFn: createCatalogComplementGroup,
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ["catalog-complement-groups"] });
            toast.success("Lista de adicionais criada com sucesso");
        },
        onError: (error) => {
            toast.error(getApiErrorMessage(error, "Erro ao criar lista de adicionais"), { duration: 8000 });
        },
    });

    const updateComplementGroupMutation = useMutation({
        mutationFn: ({ id, data }: { id: string; data: any }) => updateCatalogComplementGroup(id, data),
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ["catalog-complement-groups"] });
            toast.success("Lista de adicionais atualizada com sucesso");
        },
        onError: (error) => {
            toast.error(getApiErrorMessage(error, "Erro ao atualizar lista de adicionais"), { duration: 8000 });
        },
    });

    const deleteComplementGroupMutation = useMutation({
        mutationFn: deleteCatalogComplementGroup,
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ["catalog-complement-groups"] });
            toast.success("Lista de adicionais deletada com sucesso");
        },
        onError: (error) => {
            toast.error(getApiErrorMessage(error, "Erro ao deletar lista de adicionais"), { duration: 8000 });
        },
    });

    const duplicateComplementGroupMutation = useMutation({
        mutationFn: duplicateCatalogComplementGroup,
        onSuccess: async () => {
            await queryClient.invalidateQueries({ queryKey: ["catalog-complement-groups"] });
            toast.success("Lista duplicada com sucesso");
        },
        onError: (error) => {
            toast.error(getApiErrorMessage(error, "Erro ao duplicar lista de adicionais"), { duration: 8000 });
        },
    });

    return {
        complementGroups: complementGroups?.data || [],
        isLoading,
        createComplementGroup: createComplementGroupMutation.mutate,
        isCreating: createComplementGroupMutation.isPending,
        updateComplementGroup: updateComplementGroupMutation.mutate,
        updateComplementGroupAsync: updateComplementGroupMutation.mutateAsync,
        createComplementGroupAsync: createComplementGroupMutation.mutateAsync,
        duplicateComplementGroup: duplicateComplementGroupMutation.mutate,
        isDuplicating: duplicateComplementGroupMutation.isPending,
        duplicatingId: duplicateComplementGroupMutation.isPending ? duplicateComplementGroupMutation.variables : null,
        isUpdating: updateComplementGroupMutation.isPending,
        deleteComplementGroup: deleteComplementGroupMutation.mutate,
        isDeleting: deleteComplementGroupMutation.isPending,
    };
};
