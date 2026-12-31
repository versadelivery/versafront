"use client";

import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { X, User, Mail, Shield, Loader2, Phone, Store } from "lucide-react";
import { User as UserType } from "../services/userService";
import { useActiveShop } from "@/contexts/active-shop-context";
import { toast } from "sonner";

interface UserModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (userData: any) => Promise<void>;
  onDelete?: (userId: string) => Promise<void>;
  user?: UserType | null;
  users?: UserType[];
  isEdit?: boolean;
  loading?: boolean;
  initialDeleteConfirm?: boolean;
}

const ALL_USER_ROLES = [
  {
    value: "owner",
    label: "Proprietário (Master)",
    description: "Acesso total a todas as lojas, filiais e cobrança",
    masterOnly: true,
  },
  {
    value: "manager",
    label: "Gerente",
    description: "Gestão completa de 1 loja (sem cobrança ou filiais)",
    masterOnly: true,
  },
  {
    value: "employee",
    label: "Funcionário",
    description: "Acesso operacional em 1 ou mais lojas",
    masterOnly: false,
  },
  {
    value: "delivery_man",
    label: "Entregador",
    description: "Gestão de entregas no portal/app em 1 ou mais lojas",
    masterOnly: false,
  },
  {
    value: "external_delivery_man",
    label: "Entregador sem app",
    description: "Entregador avulso sem acesso ao aplicativo",
    masterOnly: false,
  }
];

export default function UserModal({
  isOpen,
  onClose,
  onSave,
  onDelete,
  user,
  users = [],
  isEdit = false,
  initialDeleteConfirm = false
}: UserModalProps) {
  const { isMaster, activeShopId, accessibleShops } = useActiveShop();

  const selectableShops = useMemo(
    () => accessibleShops.filter((s) => s.status !== "archived"),
    [accessibleShops],
  );

  const availableRoles = useMemo(
    () => ALL_USER_ROLES.filter((r) => isMaster || !r.masterOnly),
    [isMaster],
  );

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    role: "",
    password: "",
    confirmPassword: "",
    shop_ids: [] as number[],
  });

  const [errors, setErrors] = useState<{ [key: string]: string }>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const isExternalDeliverer = formData.role === "external_delivery_man";
  const isOwnerRole = formData.role === "owner";
  const isManagerRole = formData.role === "manager";
  const needsPassword = !isExternalDeliverer && (!isEdit || user?.attributes.role === "external_delivery_man");

  const isLastOwner = isEdit && (user?.attributes.is_master || user?.attributes.role === "owner") &&
    users.filter((u) => u.attributes.is_master || u.attributes.role === "owner").length <= 1;

  // Preencher formulário quando editando
  useEffect(() => {
    const defaultShopIds = activeShopId ? [activeShopId] : selectableShops[0] ? [selectableShops[0].id] : [];

    if (isEdit && user) {
      const existingShopIds = Array.isArray(user.attributes.shop_ids) && user.attributes.shop_ids.length > 0
        ? user.attributes.shop_ids.map(Number)
        : defaultShopIds;

      setFormData({
        name: user.attributes.name || "",
        email: user.attributes.email || "",
        phone: user.attributes.phone || "",
        role: user.attributes.role || "",
        password: "",
        confirmPassword: "",
        shop_ids: existingShopIds,
      });
    } else {
      setFormData({
        name: "",
        email: "",
        phone: "",
        role: "",
        password: "",
        confirmPassword: "",
        shop_ids: defaultShopIds,
      });
    }
    setErrors({});
    setShowDeleteConfirm(initialDeleteConfirm);
  }, [isEdit, user, isOpen, initialDeleteConfirm, activeShopId, selectableShops]);

  if (!isOpen) return null;

  const validateForm = () => {
    const newErrors: { [key: string]: string } = {};

    if (!formData.name.trim()) {
      newErrors.name = "Nome é obrigatório";
    }

    if (!isExternalDeliverer) {
      if (!formData.email.trim()) {
        newErrors.email = "E-mail é obrigatório";
      } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
        newErrors.email = "E-mail inválido";
      }
    }

    if (!formData.role) {
      newErrors.role = "Função é obrigatória";
    }

    if (isEdit && isLastOwner && formData.role !== "owner") {
      newErrors.role = "Não é possível alterar a função do último proprietário";
    }

    if (isMaster && !isOwnerRole && selectableShops.length > 0) {
      if (isManagerRole && formData.shop_ids.length !== 1) {
        newErrors.shop_ids = "O gerente deve estar vinculado a exatamente 1 loja";
      } else if (!isManagerRole && formData.shop_ids.length === 0) {
        newErrors.shop_ids = "Selecione pelo menos 1 loja";
      }
    }

    if (needsPassword) {
      if (!formData.password) {
        newErrors.password = "Senha é obrigatória";
      } else if (formData.password.length < 6) {
        newErrors.password = "Senha deve ter pelo menos 6 caracteres";
      }

      if (formData.password !== formData.confirmPassword) {
        newErrors.confirmPassword = "Senhas não coincidem";
      }
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      const shopIdsPayload =
        isMaster && !isOwnerRole && formData.shop_ids.length > 0
          ? { shop_ids: isManagerRole ? [formData.shop_ids[0]] : formData.shop_ids }
          : {};

      const userData = isExternalDeliverer
        ? {
            name: formData.name.trim(),
            phone: formData.phone.trim() || null,
            role: formData.role,
            ...shopIdsPayload,
          }
        : {
            name: formData.name.trim(),
            email: formData.email.trim(),
            role: formData.role,
            ...(needsPassword && { password: formData.password }),
            ...shopIdsPayload,
          };

      await onSave(userData);
      onClose();
    } catch (error: any) {
      const message = error.message || "";
      if (!isExternalDeliverer && (message.toLowerCase().includes("email") || message.toLowerCase().includes("e-mail") || message.toLowerCase().includes("already") || message.toLowerCase().includes("já"))) {
        setErrors((prev) => ({ ...prev, email: "Este e-mail já está cadastrado" }));
      } else {
        toast.error(message || "Erro ao salvar usuário");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!user || !onDelete) return;

    if (isLastOwner) {
      toast.error("Não é possível excluir o último proprietário da loja");
      setShowDeleteConfirm(false);
      return;
    }

    setIsSubmitting(true);
    try {
      await onDelete(user.id);
      onClose();
    } catch (error: any) {
      toast.error(error.message || "Erro ao deletar usuário");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (field === "role" && value === "manager") {
        // Gerente só pode estar vinculado a 1 loja
        const preferred =
          (activeShopId && prev.shop_ids.includes(activeShopId) ? activeShopId : prev.shop_ids[0]) ??
          activeShopId ??
          selectableShops[0]?.id;
        next.shop_ids = preferred ? [preferred] : [];
      }
      return next;
    });
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: "" }));
    }
    if (field === "role" && errors.shop_ids) {
      setErrors((prev) => ({ ...prev, shop_ids: "" }));
    }
  };

  const toggleShopId = (shopId: number) => {
    setFormData((prev) => {
      const exists = prev.shop_ids.includes(shopId);
      const shop_ids = exists
        ? prev.shop_ids.filter((id) => id !== shopId)
        : [...prev.shop_ids, shopId];
      return { ...prev, shop_ids };
    });
    if (errors.shop_ids) {
      setErrors((prev) => ({ ...prev, shop_ids: "" }));
    }
  };

  const getRoleColor = (role: string) => {
    const colors: Record<string, string> = {
      owner: "text-red-600",
      manager: "text-emerald-700",
      employee: "text-blue-600",
      delivery_man: "text-purple-600",
      external_delivery_man: "text-amber-700"
    };
    return colors[role] || "text-gray-600";
  };

  const showShopSelector = isMaster && selectableShops.length > 1 && formData.role !== "";

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-md border border-[#E5E2DD] overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header fixo */}
        <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 text-primary" />
            <h2 className="font-tomato text-base font-semibold text-gray-900">
              {isEdit ? "Editar Usuário" : "Criar Novo Usuário"}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-gray-900 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body scrollavel */}
        <div className="flex-1 overflow-y-auto bg-[#FAF9F7] px-5 py-5">
          {showDeleteConfirm ? (
            <div className="space-y-4">
              <div className="text-center">
                <div className="w-12 h-12 bg-white border border-red-400 rounded-full flex items-center justify-center mx-auto mb-4">
                  <User className="w-6 h-6 text-red-600" />
                </div>
                <h3 className="font-tomato text-base font-semibold text-gray-900 mb-2">
                  Confirmar Exclusão
                </h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Tem certeza que deseja excluir o usuário <strong className="text-gray-900">{user?.attributes.name}</strong>?
                  Esta ação não pode ser desfeita.
                </p>
              </div>

              <div className="flex gap-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowDeleteConfirm(false)}
                  className="flex-1 h-10 rounded-md border border-gray-300 cursor-pointer"
                  disabled={isSubmitting}
                >
                  Cancelar
                </Button>
                <Button
                  onClick={handleDelete}
                  className="flex-1 h-10 rounded-md border border-gray-300 cursor-pointer bg-red-600 hover:bg-red-700 text-white"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      Excluindo...
                    </>
                  ) : (
                    "Confirmar Exclusão"
                  )}
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Nome */}
              <div className="space-y-1.5">
                <Label htmlFor="name" className="text-sm font-medium">
                  Nome completo
                </Label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                  <Input
                    id="name"
                    type="text"
                    placeholder="Ex: João Silva"
                    value={formData.name}
                    onChange={(e) => handleChange("name", e.target.value)}
                    maxLength={30}
                    className={`pl-10 h-10 rounded-md border-[#E5E2DD] bg-white ${errors.name ? "border-red-400 focus:border-red-400" : ""}`}
                  />
                </div>
                {errors.name && <p className="text-xs text-red-500">{errors.name}</p>}
              </div>

              {/* Função */}
              <div className="space-y-1.5">
                <Label className="text-sm font-medium">
                  Função
                </Label>
                <Select
                  value={formData.role}
                  // O Select avisa valor vazio quando a função chega depois de montar, e apagava o campo
                  onValueChange={(value) => { if (value) handleChange("role", value) }}
                  disabled={isSubmitting}
                >
                  <SelectTrigger className={`h-10 rounded-md border-input bg-white cursor-pointer ${errors.role ? "border-red-400" : ""}`}>
                    <div className="flex items-center gap-2">
                      <Shield className="h-4 w-4 text-muted-foreground" />
                      <SelectValue placeholder="Selecione a função" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="bg-white rounded-md border border-[#E5E2DD]">
                    {availableRoles.map((role) => (
                      <SelectItem key={role.value} value={role.value}>
                        <div className="flex flex-col items-start">
                          <span className={`font-medium ${getRoleColor(role.value)}`}>
                            {role.label}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {role.description}
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.role && <p className="text-xs text-red-500">{errors.role}</p>}
              </div>

              {/* Vínculo de lojas (Master em grupos multiloja) */}
              {showShopSelector && (
                <div className="space-y-2 rounded-md border border-[#E5E2DD] bg-white p-3.5">
                  <Label className="text-sm font-medium flex items-center gap-1.5">
                    <Store className="h-4 w-4 text-primary" />
                    {isOwnerRole
                      ? "Acesso às unidades"
                      : isManagerRole
                        ? "Loja gerenciada (1 unidade)"
                        : "Lojas vinculadas"}
                  </Label>

                  {isOwnerRole ? (
                    <p className="text-xs text-muted-foreground">
                      O Proprietário Master tem acesso automático a todas as unidades do grupo.
                    </p>
                  ) : isManagerRole ? (
                    <Select
                      value={formData.shop_ids[0] ? String(formData.shop_ids[0]) : ""}
                      onValueChange={(value) => {
                        setFormData((prev) => ({ ...prev, shop_ids: [Number(value)] }));
                        if (errors.shop_ids) setErrors((prev) => ({ ...prev, shop_ids: "" }));
                      }}
                      disabled={isSubmitting}
                    >
                      <SelectTrigger className="h-10 rounded-md border-[#E5E2DD] bg-white cursor-pointer">
                        <SelectValue placeholder="Escolha a unidade" />
                      </SelectTrigger>
                      <SelectContent className="bg-white border-[#E5E2DD]">
                        {selectableShops.map((shop) => (
                          <SelectItem key={shop.id} value={String(shop.id)}>
                            {shop.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                      {selectableShops.map((shop) => {
                        const checked = formData.shop_ids.includes(shop.id);
                        return (
                          <label
                            key={shop.id}
                            className="flex items-center gap-2.5 rounded px-2 py-1.5 hover:bg-[#FAF9F7] cursor-pointer"
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={() => toggleShopId(shop.id)}
                              disabled={isSubmitting}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-gray-900 truncate">{shop.name}</p>
                              {shop.address && (
                                <p className="text-xs text-muted-foreground truncate">{shop.address}</p>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  )}

                  {errors.shop_ids && <p className="text-xs text-red-500">{errors.shop_ids}</p>}
                </div>
              )}

              {isExternalDeliverer ? (
                <div className="space-y-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="phone" className="text-sm font-medium">
                      Telefone <span className="text-xs font-normal text-muted-foreground">(opcional)</span>
                    </Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                      <Input
                        id="phone"
                        type="tel"
                        placeholder="Ex: (85) 99999-9999"
                        value={formData.phone}
                        onChange={(e) => handleChange("phone", e.target.value)}
                        maxLength={20}
                        className="pl-10 h-10 rounded-md border-[#E5E2DD] bg-white"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                    Entregador avulso sem acesso ao aplicativo. Você poderá vinculá-lo aos pedidos, acompanhar suas entregas e imprimir o nome dele na comanda.
                  </p>
                </div>
              ) : (
                <>
                  {/* Email */}
                  <div className="space-y-1.5">
                    <Label htmlFor="email" className="text-sm font-medium">
                      E-mail
                    </Label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                      <Input
                        id="email"
                        type="email"
                        placeholder="joao@exemplo.com"
                        value={formData.email}
                        onChange={(e) => handleChange("email", e.target.value)}
                        className={`pl-10 h-10 rounded-md border-[#E5E2DD] bg-white ${errors.email ? "border-red-400 focus:border-red-400" : ""}`}
                      />
                    </div>
                    {errors.email && <p className="text-xs text-red-500">{errors.email}</p>}
                  </div>

                  {/* Senhas */}
                  {needsPassword && (
                    <>
                      <div className="space-y-1.5">
                        <Label htmlFor="password" className="text-sm font-medium">
                          Senha
                        </Label>
                        <Input
                          id="password"
                          type="password"
                          placeholder="Mínimo 6 caracteres"
                          value={formData.password}
                          onChange={(e) => handleChange("password", e.target.value)}
                          className={`h-10 rounded-md border-[#E5E2DD] bg-white ${errors.password ? "border-red-400 focus:border-red-400" : ""}`}
                        />
                        {errors.password && <p className="text-xs text-red-500">{errors.password}</p>}
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="confirmPassword" className="text-sm font-medium">
                          Confirmar senha
                        </Label>
                        <Input
                          id="confirmPassword"
                          type="password"
                          placeholder="Digite a senha novamente"
                          value={formData.confirmPassword}
                          onChange={(e) => handleChange("confirmPassword", e.target.value)}
                          className={`h-10 rounded-md border-[#E5E2DD] bg-white ${errors.confirmPassword ? "border-red-400 focus:border-red-400" : ""}`}
                        />
                        {errors.confirmPassword && <p className="text-xs text-red-500">{errors.confirmPassword}</p>}
                      </div>
                    </>
                  )}
                </>
              )}

              {/* Botoes */}
              <div className="flex items-center gap-3 pt-3">
                {isEdit && onDelete && !isLastOwner && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowDeleteConfirm(true)}
                    className="h-10 px-4 rounded-md border border-red-400 text-red-600 cursor-pointer hover:bg-red-600 hover:text-white text-sm"
                    disabled={isSubmitting}
                  >
                    Excluir
                  </Button>
                )}
                <div className="flex-1" />
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  className="h-10 px-5 rounded-md border border-gray-300 cursor-pointer text-sm"
                  disabled={isSubmitting}
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  className="h-10 px-5 rounded-md border border-gray-300 cursor-pointer bg-primary text-white hover:bg-primary/90 text-sm"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                      {isEdit ? "Salvando..." : "Criando..."}
                    </>
                  ) : (
                    isEdit ? "Salvar alterações" : "Criar usuário"
                  )}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
