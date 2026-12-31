import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { userService, User, CreateUserRequest, UpdateUserRequest } from "../services/userService";

const USERS_KEY = ['users'];
const NO_USERS: User[] = [];

// Hook para gerenciar usuários. A lista é uma só para a tela toda: cada cartão do quadro de pedidos
// usa este hook, e sem cache compartilhado cada um buscava a sua.
export function useUsers() {
  const queryClient = useQueryClient();
  const [mutationError, setMutationError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: USERS_KEY,
    queryFn: async () => {
      try {
        return (await userService.getUsers()).data;
      } catch (err: any) {
        // Sem permissão é lista vazia: como erro, cada cartão que aparecesse pediria de novo
        if (err.response?.status === 403) return NO_USERS;
        throw err;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
  const users = query.data ?? NO_USERS;
  const error = mutationError ?? (query.error ? query.error.message || 'Erro ao carregar usuários' : null);

  const reload = () => queryClient.invalidateQueries({ queryKey: USERS_KEY });

  // Criar novo usuário
  const createUser = async (userData: CreateUserRequest['user']) => {
    try {
      setMutationError(null);
      const response = await userService.createUser({ user: userData });
      await reload(); // Recarregar lista
      return response.data;
    } catch (err: any) {
      const errorMessage = err.response?.data?.error || err.message || 'Erro ao criar usuário';
      setMutationError(errorMessage);
      throw new Error(errorMessage);
    }
  };

  // Atualizar usuário
  const updateUser = async (userId: string, userData: UpdateUserRequest['user']) => {
    try {
      setMutationError(null);
      const response = await userService.updateUser(userId, { user: userData });
      await reload(); // Recarregar lista
      return response.data;
    } catch (err: any) {
      const errorMessage = err.response?.data?.error || err.message || 'Erro ao atualizar usuário';
      setMutationError(errorMessage);
      throw new Error(errorMessage);
    }
  };

  // Deletar usuário
  const deleteUser = async (userId: string) => {
    try {
      setMutationError(null);
      await userService.deleteUser(userId);
      await reload(); // Recarregar lista
    } catch (err: any) {
      const errorMessage = err.response?.data?.error || err.message || 'Erro ao deletar usuário';
      setMutationError(errorMessage);
      throw new Error(errorMessage);
    }
  };

  // Obter usuário por ID
  const getUserById = (userId: string) => {
    return users.find(user => user.id === userId);
  };

  // Mapear role para nome em português
  const getRoleName = (role: string) => {
    const roleMap = {
      'owner': 'Proprietário',
      'manager': 'Gerente',
      'employee': 'Funcionário',
      'delivery_man': 'Entregador',
      'external_delivery_man': 'Entregador sem app'
    };
    return roleMap[role as keyof typeof roleMap] || role;
  };

  return {
    users,
    loading: query.isLoading,
    error,
    createUser,
    updateUser,
    deleteUser,
    getUserById,
    getRoleName,
    refetch: async () => { setMutationError(null); await query.refetch(); }
  };
}
