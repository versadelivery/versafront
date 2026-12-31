export interface Shop {
  id: string;
  attributes: {
    id: number;
    group_id?: number;
    group_name?: string | null;
    group_slug?: string | null;
    status?: string;
    display_order?: number;
    pending_branch_approval?: boolean;
    name: string;
    slug: string;
    cellphone: string;
    created_at: string;
    billing_delinquent: boolean;
    is_closed: boolean;
    approved: boolean;
    approved_at: string | null;
    blocked_at: string | null;
    blocked_reason: string | null;
    address: string | null;
    address_street: string | null;
    address_number: string | null;
    address_complement: string | null;
    address_neighborhood: string | null;
    address_city: string | null;
    address_state: string | null;
    owner: {
      name: string;
      email: string;
      phone: string | null;
    } | null;
    referred_by: {
      id: number;
      name: string;
    } | null;
  };
}

export const ADDRESS_KEYS = [
  "address_street",
  "address_number",
  "address_complement",
  "address_neighborhood",
  "address_city",
  "address_state",
] as const;

const digits = (value: string) => value.replace(/\D/g, "");

// Só o que mudou vai para a API; telefone é comparado pelos dígitos (a máscara não conta)
export function changedFields(initial: Record<string, string>, current: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(current)
      .filter(([key, value]) =>
        key === "cellphone" || key === "phone"
          ? digits(value) !== digits(initial[key])
          : value.trim() !== initial[key].trim(),
      )
      .map(([key, value]) => [key, value.trim()]),
  );
}

// Mesma regra de admin/settings/general: endereço vazio (loja antiga) ou completo
export function addressErrors(form: Record<string, string>) {
  const errors: Record<string, string> = {};
  if (ADDRESS_KEYS.every((key) => !form[key].trim())) return errors;
  if (!form.address_street.trim()) errors.address_street = "Informe a rua";
  if (!form.address_number.trim()) errors.address_number = "Informe o número (use S/N se não houver)";
  if (!form.address_neighborhood.trim()) errors.address_neighborhood = "Informe o bairro";
  if (!form.address_city.trim()) errors.address_city = "Informe a cidade";
  if (!/^[A-Za-z]{2}$/.test(form.address_state.trim())) errors.address_state = "Informe a UF (2 letras)";
  return errors;
}

// Aprovadas, menos a própria e as que ela indicou
export function referrerOptions(shops: Shop[], shopId: number) {
  return shops
    .map((shop) => shop.attributes)
    .filter((a) => a.approved && a.id !== shopId && a.referred_by?.id !== shopId)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
