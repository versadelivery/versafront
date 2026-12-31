"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ClientData } from "./types";
import { ShopResponse } from "@/types/client-catalog";
import { useParams } from "next/navigation";
import { getClientToken } from "@/lib/auth";
import { useHydrated } from "@/hooks/use-hydrated";

interface PaymentMethod {
  id: string;
  type: string;
  attributes: {
    name: string;
    description?: string;
    priority: number;
    image_url?: string;
  };
}

interface ShopPaymentConfig {
  cash: boolean;
  debit: boolean;
  credit: boolean;
  food_voucher: boolean;
  store_credit: boolean;
  asaas_pix: boolean;
  manual_pix: boolean;
  manual_pix_payment_moment?: 'on_delivery' | 'on_order' | null;
  pix_key?: string | null;
  allow_split_payment?: boolean;
}

interface DeliveryNeighborhood {
  id: number;
  name: string;
  amount: number;
  min_value_free_delivery: number | null;
}

interface ShopDeliveryConfig {
  delivery_fee_kind: string;
  amount: number;
  min_value_free_delivery: number | null;
  shop_delivery_neighborhoods: {
    data: {
      id: string;
      type: string;
      attributes: DeliveryNeighborhood;
    }[];
  };
}

interface ClientContextData {
  client: ClientData | null;
  setClient: (client: ClientData | null) => void;
  logout: () => void;
  isAuthenticated: boolean;
  shop: ShopResponse | null;
  setShop: (shop: ShopResponse | null) => void;
  paymentMethods: PaymentMethod[];
  setPaymentMethods: (methods: PaymentMethod[]) => void;
  shopPaymentConfig: ShopPaymentConfig | null;
  setShopPaymentConfig: (config: ShopPaymentConfig | null) => void;
  shopDeliveryConfig: ShopDeliveryConfig | null;
  setShopDeliveryConfig: (config: ShopDeliveryConfig | null) => void;
}

const ClientContext = createContext<ClientContextData>({} as ClientContextData);

function matchesCurrentRoute(
  storedShop: ShopResponse | null,
  routeGroupSlug: string | null,
  routeShopSlug: string | null
): boolean {
  if (!storedShop?.data?.attributes) return false;
  if (!routeGroupSlug) return true;

  const attrs = storedShop.data.attributes as any;
  const storedSlug = attrs.slug;
  const storedGroupSlug = attrs.group_slug || storedSlug;

  if (routeShopSlug) {
    return storedGroupSlug === routeGroupSlug && storedSlug === routeShopSlug;
  }

  return storedGroupSlug === routeGroupSlug || storedSlug === routeGroupSlug;
}

export function ClientProvider({ children }: { children: React.ReactNode }) {
  const params = useParams();
  const routeGroupSlug = typeof params?.slug === "string" ? params.slug : null;
  const routeShopSlug = typeof params?.shopSlug === "string" ? params.shopSlug : null;

  const [client, setClient] = useState<ClientData | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [shop, setShop] = useState<ShopResponse | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [shopPaymentConfig, setShopPaymentConfig] = useState<ShopPaymentConfig | null>(null);
  const [shopDeliveryConfig, setShopDeliveryConfig] = useState<ShopDeliveryConfig | null>(null);

  useEffect(() => {
    const storedClient = localStorage.getItem("client");
    const token = getClientToken();
    let storedShop: ShopResponse | null = null;

    try {
      const shopData = localStorage.getItem("shop");
      if (shopData) {
        storedShop = JSON.parse(shopData);
      }
    } catch (error) {
      console.error("Erro ao recuperar dados da loja:", error);
      localStorage.removeItem("shop");
    }

    if (storedClient && token) {
      try {
        const parsedClient = JSON.parse(storedClient);
        setClient(parsedClient);
        setIsAuthenticated(true);
      } catch {
        localStorage.removeItem("client");
        localStorage.removeItem("client_token");
        setClient(null);
        setIsAuthenticated(false);
      }
    }

    if (storedShop?.data && matchesCurrentRoute(storedShop, routeGroupSlug, routeShopSlug)) {
      try {
        setShop(storedShop);
        const deliveryAttrs = (storedShop.data.attributes as any)?.shop_delivery_config?.data?.attributes ?? null;
        const paymentAttrs = (storedShop.data.attributes as any)?.shop_payment_config?.data?.attributes ?? null;
        setShopDeliveryConfig(deliveryAttrs);
        setShopPaymentConfig(paymentAttrs);
      } catch {
        setShop(null);
        setShopDeliveryConfig(null);
        setShopPaymentConfig(null);
      }
    } else if (routeGroupSlug) {
      // Evita exibir dados em cache de outra filial/grupo enquanto a loja da rota atual carrega
      setShop((current) =>
        matchesCurrentRoute(current, routeGroupSlug, routeShopSlug) ? current : null
      );
    }
  }, [routeGroupSlug, routeShopSlug]);

  const handleSetClient = useCallback((newClient: ClientData | null) => {
    setClient(newClient);
    setIsAuthenticated(!!newClient);
  }, []);

  const handleLogout = useCallback(() => {
    localStorage.removeItem("client");
    localStorage.removeItem("client_token");
    setClient(null);
    setIsAuthenticated(false);
  }, []);

  const handleSetShop = useCallback((newShop: ShopResponse | null) => {
    setShop(newShop);
    if (newShop) {
      try {
        localStorage.setItem("shop", JSON.stringify(newShop));
      } catch {
        // noop
      }
      const deliveryAttrs = (newShop.data?.attributes as any)?.shop_delivery_config?.data?.attributes ?? null;
      const paymentAttrs = (newShop.data?.attributes as any)?.shop_payment_config?.data?.attributes ?? null;
      setShopDeliveryConfig(deliveryAttrs);
      setShopPaymentConfig(paymentAttrs);
    } else {
      localStorage.removeItem("shop");
      setShopDeliveryConfig(null);
      setShopPaymentConfig(null);
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("shop-updated"));
    }
  }, []);

  const handleSetPaymentMethods = useCallback((methods: PaymentMethod[]) => {
    setPaymentMethods(methods);
    if (methods.length > 0) {
      localStorage.setItem("payment_methods", JSON.stringify(methods));
    } else {
      localStorage.removeItem("payment_methods");
    }
  }, []);

  const handleSetShopPaymentConfig = useCallback((config: ShopPaymentConfig | null) => {
    setShopPaymentConfig(config);
    if (config) {
      localStorage.setItem("shop_payment_config", JSON.stringify(config));
    } else {
      localStorage.removeItem("shop_payment_config");
    }
  }, []);

  const handleSetShopDeliveryConfig = useCallback((config: ShopDeliveryConfig | null) => {
    setShopDeliveryConfig(config);
    if (config) {
      localStorage.setItem("shop_delivery_config", JSON.stringify(config));
    } else {
      localStorage.removeItem("shop_delivery_config");
    }
  }, []);

  return (
    <ClientContext.Provider
      value={{
        client,
        setClient: handleSetClient,
        logout: handleLogout,
        isAuthenticated,
        shop,
        setShop: handleSetShop,
        paymentMethods,
        setPaymentMethods: handleSetPaymentMethods,
        shopPaymentConfig,
        setShopPaymentConfig: handleSetShopPaymentConfig,
        shopDeliveryConfig,
        setShopDeliveryConfig: handleSetShopDeliveryConfig,
      }}
    >
      {children}
    </ClientContext.Provider>
  );
}

export function useClient() {
  const context = useContext(ClientContext);
  const hydrated = useHydrated();
  if (!context) {
    throw new Error("useClient deve ser usado dentro de um ClientProvider");
  }
  // A loja salva no navegador (talvez outra) só vale depois da primeira pintura, igual à do servidor
  return hydrated ? context : { ...context, shop: null };
}
