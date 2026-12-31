import { ShopResponse } from "@/types/client-catalog";
import type { PublicGroupResponse } from "@/services/public-group-service";

export type ShopFetchResult =
  | { status: 'success'; data: ShopResponse }
  | { status: 'not_found' }
  | { status: 'unavailable' }
  | { status: 'error' };

export type GroupFetchResult =
  | { status: 'success'; data: PublicGroupResponse }
  | { status: 'not_found' }
  | { status: 'unavailable' }
  | { status: 'error' };

export interface SitemapShopEntry {
  slug: string;
  groupSlug: string;
  updatedAt?: string;
}

function getApiUrls(): string[] {
  return Array.from(
    new Set(
      [
        process.env.INTERNAL_API_URL,
        process.env.NEXT_PUBLIC_API_URL,
        'http://localhost:3001',
      ].filter(Boolean)
    )
  ) as string[];
}

async function fetchJsonWithFallback<T>(
  path: string
): Promise<
  | { status: 'success'; data: T }
  | { status: 'not_found' }
  | { status: 'unavailable' }
> {
  const apiUrls = getApiUrls();
  let lastError: unknown;

  for (const apiUrl of apiUrls) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch(`${apiUrl}${path}`, {
          headers: {
            "Content-Type": "application/json",
            "ngrok-skip-browser-warning": "true",
          },
          signal: AbortSignal.timeout(10_000),
          cache: 'no-store',
        });

        if (response.ok) {
          const data = (await response.json()) as T;
          return { status: 'success', data };
        }

        if (response.status === 403) {
          return { status: 'unavailable' };
        }

        // A private Railway URL can become stale while the public URL is still
        // healthy. Try the next configured URL before treating the resource as absent.
        if (response.status === 404 && apiUrl === apiUrls[apiUrls.length - 1]) {
          return { status: 'not_found' };
        }

        lastError = new Error(`Failed to fetch ${path} from ${apiUrl}: ${response.status}`);
      } catch (error) {
        lastError = error;
      }

      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  }

  throw lastError;
}

// Sem cache SSR de 60s: publicar, pausar, mover para rascunho ou arquivar filial no painel
// precisa refletir imediatamente em /{grupo} e /{grupo}/{loja} também em produção.
export async function fetchShopBySlugServer(slug: string): Promise<ShopFetchResult> {
  try {
    return await fetchJsonWithFallback<ShopResponse>(`/customers/shops/${encodeURIComponent(slug)}`);
  } catch (error) {
    console.error('Error fetching shop by slug:', error);
    return { status: 'error' };
  }
}

export async function fetchGroupBySlugServer(groupSlug: string): Promise<GroupFetchResult> {
  try {
    return await fetchJsonWithFallback<PublicGroupResponse>(
      `/customers/groups/${encodeURIComponent(groupSlug)}`
    );
  } catch (error) {
    console.error('Error fetching group by slug:', error);
    return { status: 'error' };
  }
}

export async function fetchGroupShopServer(
  groupSlug: string,
  shopSlug: string
): Promise<ShopFetchResult> {
  try {
    return await fetchJsonWithFallback<ShopResponse>(
      `/customers/groups/${encodeURIComponent(groupSlug)}/shops/${encodeURIComponent(shopSlug)}`
    );
  } catch (error) {
    console.error('Error fetching group shop:', error);
    return { status: 'error' };
  }
}

export async function getAllShopEntries(): Promise<SitemapShopEntry[]> {
  try {
    const apiUrl = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

    const response = await fetch(`${apiUrl}/customers/shops`, {
      headers: {
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "true",
      },
      next: { revalidate: 86400 },
    });

    if (!response.ok) {
      throw new Error(`Failed to fetch shop entries: ${response.status}`);
    }

    const data = await response.json();
    const list = Array.isArray(data?.data) ? data.data : [];
    return list
      .map((shop: any) => {
        const slug = shop?.attributes?.slug;
        const groupSlug = shop?.attributes?.group_slug || slug;
        if (!slug || !groupSlug) return null;
        return {
          slug: String(slug),
          groupSlug: String(groupSlug),
          updatedAt: shop?.attributes?.updated_at,
        };
      })
      .filter(Boolean) as SitemapShopEntry[];
  } catch (error) {
    console.error('Error fetching shop entries:', error);
    return [];
  }
}

// Function to get all shop slugs for static generation (optional)
export async function getAllShopSlugs(): Promise<string[]> {
  const entries = await getAllShopEntries();
  return entries.map((entry) => entry.slug);
}
