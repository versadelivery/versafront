import api from "@/api/config";

export type UserRole = 'owner' | 'manager' | 'employee' | 'delivery_man' | 'external_delivery_man';

export const isDelivererRole = (role?: string | null): boolean =>
  role === 'delivery_man' || role === 'external_delivery_man';

export interface User {
  id: string;
  type: string;
  attributes: {
    name: string;
    email: string | null;
    phone?: string | null;
    role: UserRole;
    is_master?: boolean;
    permissions?: string[];
    shop_ids?: number[];
    created_at?: string;
    updated_at?: string;
    shop?: any; // Incluindo shop caso venha nos dados
  };
}

export interface CreateUserRequest {
  user: {
    name: string;
    email?: string | null;
    phone?: string | null;
    password?: string;
    role: UserRole;
    permissions?: string[];
    shop_ids?: number[];
  };
}

export interface UpdateUserRequest {
  user: {
    name?: string;
    email?: string | null;
    phone?: string | null;
    password?: string;
    role?: UserRole;
    permissions?: string[];
    shop_ids?: number[];
  };
}

export interface UsersResponse {
  data: User[];
}

export interface UserResponse {
  data: User;
}

export const userService = {
  // Listar todos os usuários
  getUsers: async (): Promise<UsersResponse> => {
    const response = await api.get('/users');
    return response.data;
  },

  // Obter um usuário específico
  getUser: async (id: string): Promise<UserResponse> => {
    const response = await api.get(`/users/${id}`);
    return response.data;
  },

  // Criar novo usuário
  createUser: async (userData: CreateUserRequest): Promise<UserResponse> => {
    const response = await api.post('/users', userData);
    return response.data;
  },

  // Atualizar usuário
  updateUser: async (id: string, userData: UpdateUserRequest): Promise<UserResponse> => {
    const response = await api.put(`/users/${id}`, userData);
    return response.data;
  },

  // Deletar usuário
  deleteUser: async (id: string): Promise<{ message: string }> => {
    const response = await api.delete(`/users/${id}`);
    return response.data;
  }
};
