import { hasAddressNumber } from "../utils/address-number.ts";

// Regras do cliente no PDV: o que cada tipo de pedido exige antes de ir para os itens.

export type PdvOrderType = "delivery" | "pickup" | "counter" | "table";

export interface PdvCustomerFields {
  name: string;
  phone: string;
  address: string;
  // número em campo próprio ("S/N" = sem número)
  number: string;
  neighborhood: string;
}

export interface PdvKmFields {
  address: string;
  number: string;
  neighborhood: string;
  latitude: number | null;
  longitude: number | null;
  error: string | null;
  hasQuote: boolean;
  // o pin foi confirmado no mapa
  confirmed: boolean;
}

export interface PdvRuleContext {
  orderType: PdvOrderType | null;
  customer: PdvCustomerFields;
  isPerKm: boolean;
  isPerNeighborhood: boolean;
  selectedNeighborhoodId: string;
  km: PdvKmFields;
}

export const PDV_PHONE_REGEX = /^\(\d{2}\) \d{4,5}-\d{4}$/;

// O que falta no ponto do mapa da entrega por km (site e PDV). null = pronto
export function kmLocationError(
  km: Pick<PdvKmFields, "latitude" | "longitude" | "error" | "hasQuote" | "confirmed">
): string | null {
  if (km.latitude === null || km.longitude === null) return "Confirme a localização da entrega no mapa";
  if (km.error) return km.error;
  if (!km.confirmed) return "Confirme a localização da entrega no mapa";
  if (!km.hasQuote) return "Aguarde o cálculo da taxa de entrega";
  return null;
}

// Delivery: nome, telefone e endereço. Retirada: só telefone. Balcão: nada.
export function collectCustomerErrors(ctx: PdvRuleContext): Record<string, string> {
  const errors: Record<string, string> = {};
  const { orderType, customer, km } = ctx;

  if (!orderType) {
    errors.orderType = "Escolha Delivery, Retirada ou Balcão";
    return errors;
  }
  if (orderType === "table" || orderType === "counter") return errors;

  if (orderType === "delivery" && !customer.name.trim()) {
    errors.name = "Nome é obrigatório";
  }

  if (!customer.phone) {
    errors.phone = "Telefone é obrigatório";
  } else if (!PDV_PHONE_REGEX.test(customer.phone)) {
    errors.phone = "Telefone inválido. Use o formato (XX) XXXXX-XXXX";
  }

  if (orderType !== "delivery") return errors;

  if (ctx.isPerKm) {
    if (!km.address.trim()) errors.address = "Endereço é obrigatório";
    if (!hasAddressNumber(km.number)) errors.number = "Número é obrigatório";
    if (!km.neighborhood.trim()) errors.neighborhood = "Bairro é obrigatório";
    const locationError = kmLocationError(km);
    if (locationError) errors.address = locationError;
    return errors;
  }

  if (!customer.address.trim()) errors.address = "Rua é obrigatória";
  if (!hasAddressNumber(customer.number)) errors.number = "Informe o número ou marque S/N";
  if (ctx.isPerNeighborhood) {
    if (!ctx.selectedNeighborhoodId) errors.neighborhood = "Selecione um bairro";
  } else if (!customer.neighborhood.trim()) {
    errors.neighborhood = "Bairro é obrigatório";
  }
  return errors;
}

// Telefone digitado só com dígitos; vazio quando o tipo não usa telefone
export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}
