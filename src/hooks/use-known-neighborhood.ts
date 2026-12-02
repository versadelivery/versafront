"use client";

import { useEffect, useState } from "react";

const key = (shopId: string | number) => `delivery_neighborhood_${shopId}`;

// Bairro de entrega que o cliente usou/confirmou nesta loja (gravado no pedido e na busca do último pedido)
export function saveKnownNeighborhood(shopId: string | number | null | undefined, neighborhoodId: string | number | null | undefined) {
  if (!shopId || !neighborhoodId || typeof window === "undefined") return;
  try {
    localStorage.setItem(key(shopId), String(neighborhoodId));
    window.dispatchEvent(new Event("known-neighborhood"));
  } catch {}
}

export function useKnownNeighborhood(shopId: string | number | null | undefined): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    if (!shopId) return;
    const read = () => {
      try { setId(localStorage.getItem(key(shopId))); } catch { setId(null); }
    };
    read();
    window.addEventListener("known-neighborhood", read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener("known-neighborhood", read);
      window.removeEventListener("storage", read);
    };
  }, [shopId]);
  return id;
}
