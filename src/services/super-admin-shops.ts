import { API_BASE_URL } from "@/api/routes";
import { getSuperAdminToken } from "@/lib/auth";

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
