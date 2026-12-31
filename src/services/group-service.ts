import api from "@/api/config";
import { GroupData } from "../types/catalog";

// ============================================================================
// Catalog Groups (legado — mantido intacto para o catálogo de produtos)
// ============================================================================

export const getCatalogGroups = async () => {
  try {
    const response = await api.get('/catalog_groups', {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  } catch (error) {
    console.error("Error fetching catalog groups:", error);
    return { data: [] };
  }
}

export const createGroup = async (formData: GroupData) => {
  const response = await api.post('/catalog_groups', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
};

export const updateGroup = async ({ id, formData }: { id: string; formData: FormData }) => {
  const response = await api.put(`/catalog_groups/${id}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data;
};

export const deleteGroup = async (id: string) => {
  await api.delete(`/catalog_groups/${id}`);
};

// ============================================================================
// ShopGroup & Filiais (Multiloja V1)
// ============================================================================

export type BranchStatusValue = "draft" | "published" | "paused" | "archived";

export interface ShopGroupAttributes {
  id: number;
  name: string;
  slug: string;
  status: string;
  billing_delinquent: boolean;
  delinquent_since: string | null;
  referral_code: string | null;
  max_auto_shops: number;
  active_shops_count: number;
  published_shops_count: number;
  next_requires_approval: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ShopGroupResponse {
  data: {
    id: string;
    type: string;
    attributes: ShopGroupAttributes;
  };
}

export interface GroupShopAttributes {
  id: number;
  name: string;
  slug: string;
  status: BranchStatusValue;
  approved: boolean;
  blocked: boolean;
  block_reason?: string | null;
  blocked_reason?: string | null;
  pending_branch_approval?: boolean;
  display_order: number;
  address: string | null;
  cellphone: string | null;
  is_open_now: boolean;
  needs_review: boolean;
  created_at: string;
}

export interface GroupShopItem {
  id: string;
  type: string;
  attributes: GroupShopAttributes;
}

export interface GroupShopsMeta {
  active_shops_count: number;
  max_auto_shops: number;
  next_requires_approval: boolean;
}

export interface GroupShopsResponse {
  data: GroupShopItem[];
  meta: GroupShopsMeta;
}

export interface CreateBranchPayload {
  name: string;
  slug: string;
  cellphone?: string;
  address_street?: string;
  address_number?: string;
  address_complement?: string;
  address_neighborhood?: string;
  address_city?: string;
  address_state?: string;
  clone_from_shop_id?: number | null;
}

export interface CreateBranchResponse {
  data: GroupShopItem;
  requires_approval: boolean;
  cloned_from_shop_id: number | null;
  meta: GroupShopsMeta;
}

export interface UpdateBranchStatusResponse {
  data: GroupShopItem;
  meta: GroupShopsMeta;
}

export const shopGroupService = {
  getGroup: async (): Promise<ShopGroupResponse> => {
    const response = await api.get<ShopGroupResponse>("/group");
    return response.data;
  },

  updateGroup: async (data: { name?: string; slug?: string }): Promise<ShopGroupResponse> => {
    const response = await api.put<ShopGroupResponse>("/group", { group: data });
    return response.data;
  },

  getShops: async (): Promise<GroupShopsResponse> => {
    const response = await api.get<GroupShopsResponse>("/group/shops");
    return response.data;
  },

  createBranch: async (shop: CreateBranchPayload): Promise<CreateBranchResponse> => {
    const response = await api.post<CreateBranchResponse>("/group/shops", { shop });
    return response.data;
  },

  updateBranchStatus: async (
    shopId: number | string,
    status: BranchStatusValue,
  ): Promise<UpdateBranchStatusResponse> => {
    const response = await api.patch<UpdateBranchStatusResponse>(`/group/shops/${shopId}/status`, {
      status,
    });
    return response.data;
  },

  reorderBranches: async (shopIds: number[]): Promise<GroupShopsResponse> => {
    const response = await api.patch<GroupShopsResponse>("/group/shops/reorder", {
      shop_ids: shopIds,
    });
    return response.data;
  },
};
