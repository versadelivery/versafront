import { API_BASE_URL } from "@/api/routes";
import { getSuperAdminToken } from "@/lib/auth";

export interface SuperAdminGroupShop {
  id: number;
  name: string;
  slug: string;
  status: string;
  approved: boolean;
  approved_at: string | null;
  blocked: boolean;
  blocked_at: string | null;
  blocked_reason: string | null;
  pending_branch_approval: boolean;
  display_order: number;
  address: string | null;
  cellphone: string | null;
  created_at: string;
}

export interface SuperAdminGroup {
  id: number;
  slug: string;
  name: string;
  status: string;
  billing_delinquent: boolean;
  delinquent_since: string | null;
  referral_code: string | null;
  commissions_blocked: boolean;
  referred_by_group: { id: number; name: string; slug: string } | null;
  owner: { name: string; email: string; phone: string | null } | null;
  active_shops_count: number;
  published_shops_count: number;
  current_month_revenue: number;
  created_at: string;
  shops: SuperAdminGroupShop[];
}

export async function fetchSuperAdminGroups(): Promise<SuperAdminGroup[]> {
  const response = await fetch(`${API_BASE_URL}/super_admins/groups`, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getSuperAdminToken()}`,
    },
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Erro ao carregar grupos");
  }

  const payload = await response.json();
  return payload.data || [];
}

export async function patchShop(path: string, body?: unknown) {
  const response = await fetch(`${API_BASE_URL}/super_admins/shops/${path}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getSuperAdminToken()}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Não foi possível salvar");
  }
}
