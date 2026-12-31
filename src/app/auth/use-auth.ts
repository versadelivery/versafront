import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { clientLogin, clientRegister } from "@/app/(public)/[slug]/slug-service";
import { useClient } from "@/app/(public)/[slug]/client-context";
import { extractGroupSlugFromPath } from "@/lib/store-path";

interface ClientData {
  name: string;
  email: string;
  password: string;
  cellphone: string;
  group_slug?: string;
}

function resolveGroupSlugForAuthPage(
  explicitGroupSlug?: string,
  shopAttributes?: Record<string, any> | null
): string | undefined {
  if (explicitGroupSlug?.trim()) return explicitGroupSlug.trim();

  if (typeof window !== "undefined") {
    const urlParams = new URLSearchParams(window.location.search);
    const paramGroup = urlParams.get("group_slug") || urlParams.get("group");
    if (paramGroup?.trim()) return paramGroup.trim();

    const redirectTo = urlParams.get("redirect");
    if (redirectTo) {
      const fromRedirect = extractGroupSlugFromPath(decodeURIComponent(redirectTo));
      if (fromRedirect) return fromRedirect;
    }

    const fromPath = extractGroupSlugFromPath(window.location.pathname);
    if (fromPath) return fromPath;
  }

  const fromShop = shopAttributes?.group_slug || shopAttributes?.slug;
  if (typeof fromShop === "string" && fromShop.trim()) return fromShop.trim();

  if (typeof window !== "undefined") {
    try {
      const storedAttrs = JSON.parse(localStorage.getItem("shop") || "{}")?.data?.attributes;
      const storedGroup = storedAttrs?.group_slug || storedAttrs?.slug;
      if (typeof storedGroup === "string" && storedGroup.trim()) return storedGroup.trim();
    } catch {
      // noop
    }
  }

  return undefined;
}

export function useClientRegister() {
  const { setClient, shop } = useClient();
  const router = useRouter();
  const mutation = useMutation({
    mutationFn: (data: ClientData) => {
      const { group_slug, ...customer } = data;
      const resolvedGroupSlug = resolveGroupSlugForAuthPage(
        group_slug,
        shop?.data?.attributes as any
      );
      return clientRegister(customer, resolvedGroupSlug);
    },
    onSuccess: (data) => {
      localStorage.setItem("client", JSON.stringify(data.customer));
      localStorage.setItem("client_token", data.token);
      setClient(data.customer);
      toast.success("Conta criada com sucesso");

      const urlParams = new URLSearchParams(window.location.search);
      const redirectTo = urlParams.get("redirect");
      if (redirectTo) {
        router.push(decodeURIComponent(redirectTo));
      } else {
        router.push("/");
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
  const mutation = useMutation({
    mutationFn: (data: { email: string; password: string; group_slug?: string }) => {
      const resolvedGroupSlug = resolveGroupSlugForAuthPage(
        data.group_slug,
        shop?.data?.attributes as any
      );
      return clientLogin(data.email, data.password, resolvedGroupSlug);
    },
    onSuccess: (data) => {
      localStorage.setItem("client", JSON.stringify(data.customer));
      localStorage.setItem("client_token", data.token);
      setClient(data.customer);
      toast.success("Conta logada com sucesso");

      const urlParams = new URLSearchParams(window.location.search);
      const redirectTo = urlParams.get("redirect");
      if (redirectTo) {
        router.push(decodeURIComponent(redirectTo));
      } else {
        router.push("/");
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
