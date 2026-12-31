"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import {
  UserPlus,
  Search,
  Edit,
  Users,
  Trash2,
  ArrowLeft,
  Store
} from "lucide-react";
import Link from "next/link";
import UserModal from "./components/user-modal";
import { useUsers } from "./hooks/useUsers";
import { DefaultDelivererCard } from "@/components/admin/shop-settings-cards";
import { useActiveShop } from "@/contexts/active-shop-context";
import type { User } from "./services/userService";

export default function UsersManagementPage() {
  const {
    users,
    loading,
    createUser,
    updateUser,
    deleteUser
  } = useUsers();
  const { isMaster, accessibleShops, activeShop } = useActiveShop();

  const [searchTerm, setSearchTerm] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [initialDeleteConfirm, setInitialDeleteConfirm] = useState(false);

  const showUnitsColumn = accessibleShops.length > 1;
  const shopNameById = useMemo(
    () => new Map(accessibleShops.map((s) => [s.id, s.name])),
    [accessibleShops],
  );

  const filteredUsers = users.filter((user) => {
    const query = searchTerm.toLowerCase();
    const email = (user.attributes.email || "").toLowerCase();
    const phone = (user.attributes.phone || "").toLowerCase();
    const name = (user.attributes.name || "").toLowerCase();
    return email.includes(query) || phone.includes(query) || name.includes(query);
  });

  const getRoleBadgeStyle = (role: string, userIsMaster?: boolean) => {
    if (userIsMaster || role === "owner") return "bg-white border-red-400 text-red-700";
    const styles: Record<string, string> = {
      manager: "bg-white border-emerald-500 text-emerald-700",
      employee: "bg-white border-blue-400 text-blue-700",
      delivery_man: "bg-white border-purple-400 text-purple-700",
      external_delivery_man: "bg-white border-amber-400 text-amber-700"
    };
    return styles[role] || "bg-white border-[#E5E2DD] text-gray-700";
  };

  const getRoleLabel = (role: string, userIsMaster?: boolean) => {
    if (userIsMaster || role === "owner") return showUnitsColumn ? "Proprietário (Master)" : "Proprietário";
    const labels: Record<string, string> = {
      manager: "Gerente",
      employee: "Funcionário",
      delivery_man: "Entregador",
      external_delivery_man: "Entregador sem app"
    };
    return labels[role] || role;
  };

  const canManageRow = (user: User) => {
    if (isMaster) return true;
    const privileged = Boolean(user.attributes.is_master) || user.attributes.role === "owner" || user.attributes.role === "manager";
    return !privileged;
  };

  const formatUserUnits = (user: User) => {
    if (user.attributes.is_master || user.attributes.role === "owner") {
      return "Todas as unidades";
    }
    const ids = user.attributes.shop_ids ?? [];
    if (ids.length === 0) return activeShop?.name || "—";
    const names = ids.map((id) => shopNameById.get(Number(id))).filter(Boolean) as string[];
    return names.length > 0 ? names.join(", ") : `${ids.length} unidade(s)`;
  };

  const handleCreateUser = () => {
    setSelectedUser(null);
    setIsEditing(false);
    setInitialDeleteConfirm(false);
    setIsModalOpen(true);
  };

  const handleEditUser = (user: User) => {
    setSelectedUser(user);
    setIsEditing(true);
    setInitialDeleteConfirm(false);
    setIsModalOpen(true);
  };

  const handleSaveUser = async (userData: any) => {
    if (isEditing && selectedUser) {
      await updateUser(selectedUser.id, userData);
    } else {
      await createUser(userData);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    await deleteUser(userId);
  };

  const handleConfirmDeleteUser = (user: User) => {
    setSelectedUser(user);
    setIsEditing(true);
    setInitialDeleteConfirm(true);
    setIsModalOpen(true);
  };

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      {/* Header admin padrao */}
      <div className="bg-white border-b border-[#E5E2DD]">
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4 min-w-0">
              <Link
                href="/admin/settings"
                className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
                <span className="text-sm font-medium hidden sm:block">Voltar</span>
              </Link>
              <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
              <h1 className="font-tomato text-base sm:text-lg font-bold text-gray-900 truncate">
                Gerenciamento de Usuários
              </h1>
              {activeShop?.name && (
                <span className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] px-2.5 py-1 text-xs font-medium text-gray-700">
                  <Store className="h-3.5 w-3.5 text-primary" />
                  {activeShop.name}
                </span>
              )}
            </div>
            <Button
              className="rounded-md border border-gray-300 cursor-pointer bg-primary text-white hover:bg-primary/90 gap-2"
              onClick={handleCreateUser}
            >
              <UserPlus className="h-4 w-4" />
              Criar usuário
            </Button>
          </div>
        </div>
      </div>

      {/* Conteudo */}
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* SectionCard: Usuarios */}
        <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E5E2DD] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-primary" />
              <h2 className="font-tomato text-base font-semibold text-gray-900">Usuários</h2>
              <span className="text-sm text-muted-foreground">({users.length})</span>
            </div>
            <div className="relative w-full max-w-xs">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                placeholder="Buscar por email ou nome..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 h-9 text-sm rounded-md border-[#E5E2DD]"
              />
            </div>
          </div>

          {/* Tabela */}
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-[#E5E2DD]">
                  <TableHead className="font-medium text-sm text-muted-foreground py-3">ID</TableHead>
                  <TableHead className="font-medium text-sm text-muted-foreground py-3">E-mail / Telefone</TableHead>
                  <TableHead className="font-medium text-sm text-muted-foreground py-3">Nome</TableHead>
                  <TableHead className="font-medium text-sm text-muted-foreground py-3">Tipo</TableHead>
                  {showUnitsColumn && (
                    <TableHead className="font-medium text-sm text-muted-foreground py-3">Unidades</TableHead>
                  )}
                  <TableHead className="font-medium text-sm text-muted-foreground py-3 text-center">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredUsers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={showUnitsColumn ? 6 : 5} className="text-center py-12 text-muted-foreground">
                      <div className="flex flex-col items-center gap-2">
                        <Users className="h-8 w-8 text-gray-300" />
                        <p className="text-sm">Nenhum usuário encontrado</p>
                        {searchTerm && (
                          <p className="text-sm text-muted-foreground">Tente buscar por outros termos</p>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredUsers.map((user) => {
                    const editable = canManageRow(user);
                    return (
                      <TableRow key={user.id} className="border-b border-[#E5E2DD] last:border-b-0">
                        <TableCell className="text-sm font-medium py-3.5">
                          #{user.id}
                        </TableCell>
                        <TableCell className="text-sm py-3.5">
                          {user.attributes.email || user.attributes.phone || (
                            <span className="text-muted-foreground">Sem acesso ao app</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm py-3.5 text-muted-foreground">
                          {user.attributes.name === "-" ? "Não informado" : user.attributes.name}
                        </TableCell>
                        <TableCell className="py-3.5">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-md border text-sm font-medium ${getRoleBadgeStyle(user.attributes.role, user.attributes.is_master)}`}>
                            {getRoleLabel(user.attributes.role, user.attributes.is_master)}
                          </span>
                        </TableCell>
                        {showUnitsColumn && (
                          <TableCell className="text-xs text-muted-foreground py-3.5 max-w-[240px]">
                            <span className="line-clamp-2">{formatUserUnits(user)}</span>
                          </TableCell>
                        )}
                        <TableCell className="py-3.5 text-center">
                          {editable ? (
                            <div className="flex items-center justify-center gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 px-3 text-sm rounded-md border border-gray-300 cursor-pointer hover:bg-primary hover:text-white"
                                onClick={() => handleEditUser(user)}
                              >
                                <Edit className="h-3.5 w-3.5 mr-1" />
                                Editar
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 px-3 text-sm rounded-md border border-red-400 text-red-600 cursor-pointer hover:bg-red-600 hover:text-white"
                                onClick={() => handleConfirmDeleteUser(user)}
                              >
                                <Trash2 className="h-3.5 w-3.5 mr-1" />
                                Excluir
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">Somente Master</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {/* Rodape */}
          {filteredUsers.length > 0 && (
            <div className="px-5 py-3 border-t border-[#E5E2DD] flex items-center justify-between text-sm text-muted-foreground">
              <span>Mostrando {filteredUsers.length} de {users.length} usuários</span>
              <span>Total de usuários: {users.length}</span>
            </div>
          )}
        </div>

        <div className="mt-5">
          <DefaultDelivererCard />
        </div>
      </div>

      {/* Modal de usuario */}
      <UserModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSave={handleSaveUser}
        onDelete={handleDeleteUser}
        user={selectedUser}
        users={users}
        isEdit={isEditing}
        loading={loading}
        initialDeleteConfirm={initialDeleteConfirm}
      />
    </div>
  );
}
