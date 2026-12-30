"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { usePhoneMask } from "@/hooks/use-phone-mask";
import { patchShop } from "@/services/super-admin-shops";
import { cn } from "@/lib/utils";
import { ShopDialog, type ShopDialogProps } from "./shop-dialog";
import { ADDRESS_KEYS, addressErrors, changedFields, type Shop } from "./shop-forms";

export function EditShopDialog({ shop, ...dialog }: ShopDialogProps & { shop: Shop }) {
  const { formatPhone } = usePhoneMask();
  const mask = (value: string) => (value.replace(/\D/g, "") ? formatPhone(value) : "");
  // Número gravado com mais de 11 dígitos aparece inteiro, sem cortar
  const initialPhone = (value: string | null | undefined) =>
    value && value.replace(/\D/g, "").length > 11 ? value : mask(value ?? "");

  const { attributes } = shop;
  const [initial] = useState(() => ({
    owner: {
      name: attributes.owner?.name ?? "",
      email: attributes.owner?.email ?? "",
      phone: initialPhone(attributes.owner?.phone),
    } as Record<string, string>,
    shop: {
      name: attributes.name ?? "",
      cellphone: initialPhone(attributes.cellphone),
      ...Object.fromEntries(ADDRESS_KEYS.map((key) => [key, attributes[key] ?? ""])),
    } as Record<string, string>,
  }));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const shopChanges = changedFields(initial.shop, form.shop);
  const ownerChanges = attributes.owner ? changedFields(initial.owner, form.owner) : {};
  const hasShopChanges = Object.keys(shopChanges).length > 0;
  const hasOwnerChanges = Object.keys(ownerChanges).length > 0;

  const submit = () => {
    // Só cobra o endereço completo se alguém mexeu nele
    const found = ADDRESS_KEYS.some((key) => key in shopChanges) ? addressErrors(form.shop) : {};
    setErrors(found);
    if (Object.keys(found).length > 0) {
      toast.error("Confira os campos destacados em vermelho");
      return null;
    }
    return patchShop(shop.id, {
      ...(hasShopChanges && { shop: shopChanges }),
      ...(hasOwnerChanges && { owner: ownerChanges }),
    });
  };

  const field = (
    group: "owner" | "shop",
    key: string,
    label: string,
    { hint, className, ...props }: React.ComponentProps<typeof Input> & { hint?: string } = {},
  ) => {
    const id = `${group}-${key}`;
    const isPhone = key === "phone" || key === "cellphone";
    return (
      <div className={cn("min-w-0 space-y-1.5", className)}>
        <Label htmlFor={id}>{label}</Label>
        <Input
          id={id}
          {...(isPhone && { type: "tel", inputMode: "tel" as const, placeholder: "(11) 99999-9999" })}
          {...props}
          value={form[group][key]}
          onChange={(event) => {
            const value = isPhone ? mask(event.target.value) : event.target.value;
            setForm((previous) => ({ ...previous, [group]: { ...previous[group], [key]: value } }));
            setErrors((previous) => ({ ...previous, [key]: "" }));
          }}
          aria-invalid={!!errors[key]}
          className="h-10 rounded-md border-[#E5E2DD]"
        />
        {errors[key] && <p className="text-xs text-red-500">{errors[key]}</p>}
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
    );
  };

  return (
    <ShopDialog
      {...dialog}
      title={`Editar ${attributes.name}`}
      className="sm:max-w-2xl"
      submitLabel="Salvar"
      successMessage="Dados salvos"
      disabled={!hasShopChanges && !hasOwnerChanges}
      submit={submit}
    >
      {attributes.owner && (
        <fieldset className="grid min-w-0 gap-3 sm:grid-cols-2">
          <legend className="mb-2 font-tomato text-base font-semibold">Dono</legend>
          {field("owner", "name", "Nome do dono")}
          {field("owner", "phone", "Telefone do dono")}
          {field("owner", "email", "E-mail do dono", {
            type: "email",
            autoCapitalize: "none",
            spellCheck: false,
            className: "sm:col-span-2",
            hint: "É o login do dono. Ele entra com o novo e-mail e a mesma senha.",
          })}
        </fieldset>
      )}

      <fieldset className="grid min-w-0 gap-3 sm:grid-cols-6">
        <legend className="mb-2 font-tomato text-base font-semibold">Loja</legend>
        {field("shop", "name", "Nome da loja", { className: "sm:col-span-3", hint: "O link da loja não muda." })}
        {field("shop", "cellphone", "Telefone da loja", { className: "sm:col-span-3" })}
        {!form.shop.address_street && attributes.address && (
          <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 sm:col-span-6">
            Endereço atual cadastrado: <span className="font-medium">{attributes.address}</span>. Preencha os campos abaixo
            para detalhar rua e número.
          </p>
        )}
        {field("shop", "address_street", "Rua", { className: "sm:col-span-4", maxLength: 120 })}
        {field("shop", "address_number", "Número", { className: "sm:col-span-2", maxLength: 20 })}
        {field("shop", "address_complement", "Complemento", { className: "sm:col-span-3", maxLength: 80 })}
        {field("shop", "address_neighborhood", "Bairro", { className: "sm:col-span-3", maxLength: 120 })}
        {field("shop", "address_city", "Cidade", { className: "sm:col-span-4", maxLength: 120 })}
        {field("shop", "address_state", "UF", { className: "sm:col-span-2", maxLength: 2 })}
      </fieldset>
    </ShopDialog>
  );
}
