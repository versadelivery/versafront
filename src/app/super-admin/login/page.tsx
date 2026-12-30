"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AuthLayout } from "@/components/auth/auth-layout";
import { AuthFormInput } from "@/components/auth/auth-form-input";
import { errorText } from "@/components/super-admin/ui";
import { setSuperAdminToken } from "@/lib/auth";
import { API_BASE_URL } from "@/api/routes";

interface LoginFormData {
  email: string;
  password: string;
}

export default function SuperAdminLogin() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formData, setFormData] = useState<LoginFormData>({
    email: "",
    password: ""
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(`${API_BASE_URL}/super_admins/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Erro ao fazer login");
      }

      setSuperAdminToken(data.token);
      router.push("/super-admin");
    } catch (err) {
      setError(errorText(err, "Erro ao fazer login"));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout title="Super Admin">
      <p className="-mt-6 mb-8 text-center text-sm text-[#474747]">Acesso restrito ao painel administrativo da plataforma</p>
      <form onSubmit={handleSubmit} className="space-y-4">
        <AuthFormInput
          type="email"
          name="email"
          placeholder="seu@email.com"
          value={formData.email}
          onChange={handleChange}
          disabled={isLoading}
          label="Email"
        />
        <AuthFormInput
          type="password"
          name="password"
          placeholder="Sua senha"
          value={formData.password}
          onChange={handleChange}
          disabled={isLoading}
          label="Senha"
          showPasswordToggle
        />
        {error && (
          <p role="alert" className="text-center text-sm text-red-500">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={isLoading}
          aria-label={isLoading ? "Entrando..." : undefined}
          className="w-full bg-[#1B1B1B] hover:bg-black text-white text-base font-medium py-4 rounded-2xl transition-colors cursor-pointer disabled:opacity-50"
        >
          {isLoading ? <Loader2 className="w-5 h-5 animate-spin mx-auto" /> : "Entrar"}
        </button>
      </form>
    </AuthLayout>
  );
}
