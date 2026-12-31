import { useMutation, useQuery } from "@tanstack/react-query";
import { clientLogin, clientRegister, fetchShopByGroupAndSlug } from "./slug-service";
import { ClientData } from "./types";
import { toast } from "sonner";
import { useClient } from "./client-context";
import { useParams, useRouter } from "next/navigation";
import { extractGroupSlugFromPath, resolveStoreRoute, storePath } from "@/lib/store-path";

export function useShopBySlug(slug: string, shopSlug?: string | null) {
  const { setShop } = useClient();
  const normalizedShopSlug = shopSlug || undefined;

  return useQuery({
    queryKey: normalizedShopSlug ? ["shop", slug, normalizedShopSlug] : ["shop", slug],
    queryFn: async () => {
      const data = await fetchShopByGroupAndSlug(slug, normalizedShopSlug);
      setShop(data);
      return data;
    },
    enabled: Boolean(slug),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}

function resolveGroupSlugForAuth(
  params: ReturnType<typeof useParams>,
  shopAttributes?: Record<string, any> | null
): string | undefined {
  const route = resolveStoreRoute(params as any, shopAttributes as any);
  if (route.groupSlug) return route.groupSlug;
  if (typeof window !== "undefined") {
    return extractGroupSlugFromPath(window.location.pathname) ?? undefined;
  }
  return undefined;
}

function resolveRedirectTarget(
  redirectTo: string,
  params: ReturnType<typeof useParams>,
  shopAttributes?: Record<string, any> | null
): string {
  const decoded = decodeURIComponent(redirectTo);
  if (decoded.startsWith("/")) return decoded;

  const route = resolveStoreRoute(params as any, shopAttributes as any);
  if (route.groupSlug) {
    return storePath(route.groupSlug, route.shopSlug, route.isMultiShop, decoded);
  }
  return `/${decoded.replace(/^\/+/, "")}`;
}

export function useClientRegister() {
  const { setClient, shop } = useClient();
  const router = useRouter();
  const params = useParams();

  const mutation = useMutation({
    mutationFn: (data: ClientData) => {
      const groupSlug = resolveGroupSlugForAuth(params, shop?.data?.attributes as any);
      return clientRegister(data, groupSlug);
    },
    onSuccess: (data) => {
      localStorage.setItem("client", JSON.stringify(data.customer));
      localStorage.setItem("client_token", data.token);
      setClient(data.customer);
      toast.success("Conta criada com sucesso");

      const urlParams = new URLSearchParams(window.location.search);
      const redirectTo = urlParams.get("redirect");
      if (redirectTo) {
        router.push(resolveRedirectTarget(redirectTo, params, shop?.data?.attributes as any));
      } else {
        router.back();
      }
    },
    onError: (error: any) => {
      console.error("Erro no registro:", error);
      let errorMessage = "Erro ao registrar conta";

      if (error?.response?.data?.error) {
        errorMessage = error.response.data.error;
      } else if (error?.message) {
        errorMessage = error.message;
      }

      toast.error(errorMessage);
    },
  });

  return { register: mutation.mutate, isLoading: mutation.isPending };
}

export function useClientLogin() {
  const { setClient, shop } = useClient();
  const router = useRouter();
  const params = useParams();

  const mutation = useMutation({
    mutationFn: (data: { email: string; password: string }) => {
      const groupSlug = resolveGroupSlugForAuth(params, shop?.data?.attributes as any);
      return clientLogin(data.email, data.password, groupSlug);
    },
    onSuccess: (data) => {
      localStorage.setItem("client", JSON.stringify(data.customer));
      localStorage.setItem("client_token", data.token);
      setClient(data.customer ?? data);
      toast.success("Conta logada com sucesso");

      const urlParams = new URLSearchParams(window.location.search);
      const redirectTo = urlParams.get("redirect");
      if (redirectTo) {
        router.push(resolveRedirectTarget(redirectTo, params, shop?.data?.attributes as any));
      } else {
        router.back();
      }
    },
    onError: (error: any) => {
      console.error("Erro no login:", error);
      let errorMessage = "Erro ao fazer login";

      if (error?.response?.data?.error) {
        errorMessage = error.response.data.error;
      } else if (error?.message) {
        errorMessage = error.message;
      }

      toast.error(errorMessage);
    },
  });

  return { login: mutation.mutate, isLoading: mutation.isPending };
}
