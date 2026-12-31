"use client";

import { useState, useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { SaveActions, useSaveBar } from "@/components/admin/save-bar";
import { ImageIcon, Upload, MapPin, Phone, Mail, Settings, ArrowLeft, Tag, Globe } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useShop } from "@/hooks/use-shop";
import { useActiveShop } from "@/contexts/active-shop-context";
import { ShopAttributes } from "@/services/shop";
import { usePhoneMask } from "@/hooks/use-phone-mask";
import { buildStoreLinks } from "@/components/admin/branches/branch-utils";
import Link from "next/link";
import defaultBanner from "../../../../../public/img/admin-banner-default.jpg";

const BANNER_TYPES = ["image/jpeg", "image/png", "image/webp"];
const BANNER_MAX_BYTES = 8 * 1024 * 1024;
const formDataSlugFallback = (slug?: string) => slug ?? "";

export default function GeneralSettingsPage() {
  const { shop, isLoading, updateShop, isUpdating } = useShop();
  const { group, isMaster, publishedShopsCount } = useActiveShop();
  const effectiveGroupSlug = shop?.group_slug ?? group?.slug ?? "";
  const isMultiLink =
    (shop?.published_shops_count ?? publishedShopsCount) > 1 ||
    (!!effectiveGroupSlug && !!shop?.slug && effectiveGroupSlug !== shop.slug);
  const shopDomain =
    process.env.NEXT_PUBLIC_SHOP_DOMAIN ||
    (typeof window !== "undefined" ? window.location.origin : "https://versadelivery.com.br");
  const storeLinks = buildStoreLinks({
    origin: shopDomain,
    groupSlug: effectiveGroupSlug,
    shopSlug: formDataSlugFallback(shop?.slug),
    publishedShopsCount: shop?.published_shops_count ?? publishedShopsCount,
  });
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  // null = sem banner próprio (vale a imagem padrão)
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [formData, setFormData] = useState<Partial<ShopAttributes>>({});
  const [hasChanges, setHasChanges] = useState(false);
  const [initialData, setInitialData] = useState<Partial<ShopAttributes>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const { formatPhone } = usePhoneMask();

  useEffect(() => {
    if (shop && !isLoading && !isUpdating) {
      const initial = {
        name: shop.name || "",
        description: shop.description || "",
        cellphone: shop.cellphone || "",
        address: shop.address || "",
        address_street: shop.address_street || "",
        address_number: shop.address_number || "",
        address_complement: shop.address_complement || "",
        address_neighborhood: shop.address_neighborhood || "",
        address_city: shop.address_city || "",
        address_state: shop.address_state || "",
        email: shop.email || "",
        slug: shop.slug,
        image: null,
        admin_banner: null,
        remove_admin_banner: false,
        business_category: shop.business_category || "other"
      };

      if (!(initialData as any).slug || (initialData as any).slug !== shop.slug) {
        setInitialData(initial);
        setFormData(initial);
      } else {
        setInitialData(initial);
      }

      setLogoPreview(shop.image_url || null);
      setBannerPreview(shop.admin_banner_url || null);
      // Depois de salvar, o arquivo já está no servidor: não deixa o formulário "sujo"
      setFormData(prev => ({ ...prev, admin_banner: null, remove_admin_banner: false }));
    }
  }, [shop, isLoading, isUpdating]);

  useEffect(() => {
    if (initialData && formData) {
      const changesDetected = Object.keys(formData).some(key => {
        if (key === 'image') {
          return formData.image !== null;
        }
        if (key === 'admin_banner') {
          return formData.admin_banner !== null;
        }
        return formData[key as keyof typeof formData] !== initialData[key as keyof typeof initialData];
      });
      setHasChanges(changesDetected);
    }
  }, [formData, initialData]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setLogoPreview(reader.result as string);
      };
      reader.readAsDataURL(file);
      setFormData(prev => ({ ...prev, image: file }));
    }
  };

  const handleBannerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!BANNER_TYPES.includes(file.type)) {
      toast.error("O banner deve ser JPG, PNG ou WebP");
      return;
    }
    if (file.size > BANNER_MAX_BYTES) {
      toast.error("O banner deve ter no máximo 8 MB");
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => setBannerPreview(reader.result as string);
    reader.readAsDataURL(file);
    setFormData(prev => ({ ...prev, admin_banner: file, remove_admin_banner: false }));
  };

  // Volta para a imagem padrão: o banner próprio só é apagado ao salvar
  const handleBannerReset = () => {
    setBannerPreview(null);
    setFormData(prev => ({ ...prev, admin_banner: null, remove_admin_banner: !!shop?.admin_banner_url }));
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors(prev => ({ ...prev, [name]: "" }));
    }
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatPhone(e.target.value);
    setFormData(prev => ({ ...prev, cellphone: formatted }));
    if (fieldErrors.cellphone) {
      setFieldErrors(prev => ({ ...prev, cellphone: "" }));
    }
  };

  const handleSlugChange = (value: string) => {
    const slug = value
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .replace(/-{2,}/g, "-");
    setFormData(prev => ({ ...prev, slug }));
    setFieldErrors(prev => ({ ...prev, slug: "" }));
  };

  const validateForm = (): boolean => {
    const errors: Record<string, string> = {};

    if (!formData.name?.trim()) {
      errors.name = "Nome do estabelecimento é obrigatório";
    }

    const reservedSlugs = isMultiLink
      ? new Set(["carrinho", "conferir", "meus-pedidos", "checkout", "pedidos", "avaliar", "login", "register", "auth", "admin", "api", "new", "edit"])
      : new Set(["admin", "super-admin", "login", "register", "auth", "pedidos", "delivery", "avaliar", "privacidade", "termos", "sitemap", "api", "rails", "assets", "images"]);
    const minLen = isMultiLink ? 2 : 3;
    if (!formData.slug || formData.slug.length < minLen) {
      errors.slug = `O link deve ter pelo menos ${minLen} caracteres`;
    } else if (formData.slug.length > 60) {
      errors.slug = "O link deve ter no máximo 60 caracteres";
    } else if (reservedSlugs.has(formData.slug)) {
      errors.slug = "Este link é reservado pelo sistema";
    }

    if (formData.cellphone) {
      const digits = formData.cellphone.replace(/\D/g, '');
      if (digits.length > 0 && (digits.length < 10 || digits.length > 11)) {
        errors.cellphone = "Telefone deve ter formato (XX) XXXX-XXXX ou (XX) XXXXX-XXXX";
      }
    }

    // Endereço estruturado: vazio (loja antiga) ou completo. Preencher só uma parte deixa o endereço pela metade.
    const addressFields = ["address_street", "address_number", "address_neighborhood", "address_city", "address_state"] as const;
    const anyAddress = addressFields.some((key) => String(formData[key] ?? "").trim() !== "") ||
      String(formData.address_complement ?? "").trim() !== "";
    if (anyAddress) {
      if (!String(formData.address_street ?? "").trim()) errors.address_street = "Informe a rua";
      if (!String(formData.address_number ?? "").trim()) errors.address_number = "Informe o número (use S/N se não houver)";
      if (!String(formData.address_neighborhood ?? "").trim()) errors.address_neighborhood = "Informe o bairro";
      if (!String(formData.address_city ?? "").trim()) errors.address_city = "Informe a cidade";
      if (!/^[A-Za-z]{2}$/.test(String(formData.address_state ?? "").trim())) errors.address_state = "Informe a UF (2 letras)";
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!hasChanges) return;
    if (!validateForm()) {
      toast.error("Confira os campos destacados em vermelho");
      return;
    }

    updateShop({
      ...formData,
      business_category: formData.business_category || "other",
    });
  };

  const handleCancel = () => {
    setFormData(initialData);
    setLogoPreview(shop?.image_url || null);
    setBannerPreview(shop?.admin_banner_url || null);
    setHasChanges(false);
    setFieldErrors({});
  };

  useSaveBar({
    dirty: hasChanges,
    saving: isUpdating,
    onSave: () => (document.getElementById("general-settings-form") as HTMLFormElement | null)?.requestSubmit(),
    onCancel: handleCancel,
  });

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center">
        <div className="text-sm text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      {/* Header admin padrao */}
      <div className="bg-white border-b border-[#E5E2DD]">
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16">
            <div className="flex min-w-0 items-center gap-2 sm:gap-4">
              <Link
                href="/admin/settings"
                className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
                <span className="text-sm font-medium hidden sm:block">Voltar</span>
              </Link>
              <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
              <h1 className="truncate font-tomato text-sm sm:text-lg font-bold text-gray-900">Cadastro da Loja</h1>
            </div>
            <SaveActions />
          </div>
        </div>
      </div>

      {/* Conteúdo */}
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <form id="general-settings-form" onSubmit={handleSubmit} className="space-y-5">

          {/* SectionCard: Informações do Estabelecimento */}
          <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
              <Settings className="h-4 w-4 text-primary" />
              <h2 className="font-tomato text-base font-semibold text-gray-900">Informações do Estabelecimento</h2>
            </div>
            <div className="px-5 py-5">
              <div className="flex flex-col md:flex-row gap-6">
                {/* Logo */}
                <div className="flex-shrink-0">
                  <Label className="block mb-2 text-sm font-medium text-muted-foreground">
                    Logo do Estabelecimento
                  </Label>
                  <div className="relative group">
                    <div className="w-36 h-36 rounded-md bg-[#F0EFEB] border border-[#E5E2DD] overflow-hidden flex items-center justify-center transition-colors group-hover:border-primary relative">
                      {logoPreview ? (
                        <>
                          <img
                            src={logoPreview}
                            alt="Logo preview"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center">
                            <ImageIcon className="w-6 h-6 mb-1.5 text-white" />
                            <span className="text-xs text-white">Clique para trocar</span>
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-col items-center justify-center p-4 text-center">
                          <ImageIcon className="w-6 h-6 mb-1.5 text-gray-400 group-hover:text-primary" />
                          <span className="text-xs text-muted-foreground group-hover:text-primary">
                            Clique para enviar
                          </span>
                        </div>
                      )}
                      <input
                        type="file"
                        name="image"
                        accept="image/*"
                        onChange={handleImageChange}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-center gap-1 text-xs text-muted-foreground">
                      <Upload className="w-3 h-3" />
                      <span>Formatos: PNG, JPG</span>
                    </div>
                  </div>
                </div>

                {/* Nome e Descrição */}
                <div className="flex-1 space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="name" className="text-sm font-medium">
                      Nome do Estabelecimento <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="name"
                      name="name"
                      value={formData.name || ""}
                      onChange={handleInputChange}
                      placeholder="Açougue Central"
                      className={`h-10 text-base rounded-md border-[#E5E2DD] focus-visible:ring-primary ${fieldErrors.name ? "border-red-400 focus-visible:ring-red-400" : ""}`}
                    />
                    {fieldErrors.name && <p className="text-xs text-red-500">{fieldErrors.name}</p>}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="slug" className="flex items-center gap-2 text-sm font-medium">
                      <Globe className="h-3.5 w-3.5 text-muted-foreground" /> {isMultiLink ? "Link desta unidade" : "Link da loja"}
                    </Label>
                    <div className={`flex h-10 overflow-hidden rounded-md border bg-white focus-within:ring-1 focus-within:ring-primary ${fieldErrors.slug ? "border-red-400" : "border-[#E5E2DD]"}`}>
                      <span className="hidden items-center border-r border-[#E5E2DD] bg-[#F7F6F3] px-3 text-sm text-muted-foreground sm:flex">
                        {isMultiLink && effectiveGroupSlug
                          ? `versadelivery.com.br/${effectiveGroupSlug}/`
                          : "versadelivery.com.br/"}
                      </span>
                      <Input id="slug" name="slug" value={formData.slug || ""} onChange={(event) => handleSlugChange(event.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="h-full rounded-none border-0 shadow-none focus-visible:ring-0" placeholder="minha-loja" />
                    </div>
                    {fieldErrors.slug ? (
                      <p className="text-xs text-red-500">{fieldErrors.slug}</p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {isMultiLink
                          ? "Link direto desta unidade dentro do grupo. O endereço anterior continuará funcionando."
                          : "O link deve ser único. O endereço anterior continuará funcionando."}
                      </p>
                    )}
                    {storeLinks.length > 1 && (
                      <div className="mt-2 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] px-3 py-2 text-xs space-y-1">
                        {storeLinks.map((item) => (
                          <div key={item.kind} className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-gray-700">{item.label}:</span>
                            <span className="font-mono text-muted-foreground break-all">{item.url}</span>
                          </div>
                        ))}
                        {isMaster && (
                          <p className="pt-1 text-muted-foreground">
                            Para alterar o link principal do grupo, acesse{" "}
                            <Link href="/admin/settings/branches" className="text-primary font-medium hover:underline">
                              Configurações &gt; Filiais
                            </Link>.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="description" className="text-sm font-medium">
                      Descrição
                    </Label>
                    <Textarea
                      id="description"
                      name="description"
                      value={formData.description || ""}
                      onChange={handleInputChange}
                      placeholder="As melhores carnes da cidade"
                      className="min-h-24 text-base rounded-md border-[#E5E2DD] focus-visible:ring-primary"
                    />
                    <p className="text-xs text-muted-foreground">
                      Uma breve descrição que aparecerá para seus clientes
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="business_category" className="flex items-center gap-2 text-sm font-medium">
                      <Tag className="w-3.5 h-3.5 text-muted-foreground" />
                      Categoria do Negócio
                    </Label>
                    <Select
                      value={formData.business_category || "other"}
                      onValueChange={(value) => setFormData(prev => ({ ...prev, business_category: value }))}
                    >
                      <SelectTrigger className="h-10 text-sm border-input rounded-md bg-secondary cursor-pointer">
                        <SelectValue placeholder="Selecione a categoria" />
                      </SelectTrigger>
                      <SelectContent className="rounded-md border-[#E5E2DD]">
                        <SelectItem value="acougue">Açougue</SelectItem>
                        <SelectItem value="frigorifico">Frigorífico</SelectItem>
                        <SelectItem value="peixaria">Peixaria</SelectItem>
                        <SelectItem value="hortifruti">Hortifrútis</SelectItem>
                        <SelectItem value="pizzaria">Pizzaria</SelectItem>
                        <SelectItem value="hamburgueria">Hamburgueria</SelectItem>
                        <SelectItem value="other">Outros</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Usado para categorização na listagem pública de lojas
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* SectionCard: Banner do painel */}
          <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-primary" />
              <h2 className="font-tomato text-base font-semibold text-gray-900">Banner do Painel</h2>
            </div>
            <div className="px-5 py-5 space-y-3">
              <p className="text-sm text-muted-foreground">
                Imagem que aparece no topo do painel (/admin) e na tela inicial do app. Sem banner próprio, usamos a imagem padrão.
              </p>
              <div className="relative h-40 sm:h-52 w-full overflow-hidden rounded-md border border-[#E5E2DD] bg-black">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={bannerPreview || defaultBanner.src}
                  alt="Banner do painel"
                  data-testid="banner-preview"
                  className="h-full w-full object-cover opacity-60"
                />
                <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
                  {bannerPreview ? "Banner da loja" : "Imagem padrão"}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-md border border-[#E5E2DD] px-3 text-sm font-medium hover:border-primary">
                  <Upload className="h-4 w-4" />
                  {bannerPreview ? "Trocar banner" : "Enviar banner"}
                  <input
                    type="file"
                    name="admin_banner"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleBannerChange}
                    className="sr-only"
                  />
                </label>
                {bannerPreview && (
                  <button
                    type="button"
                    onClick={handleBannerReset}
                    className="h-10 rounded-md border border-[#E5E2DD] px-3 text-sm hover:border-primary"
                  >
                    Usar imagem padrão
                  </button>
                )}
                <span className="text-xs text-muted-foreground">JPG, PNG ou WebP, até 8 MB. Sugestão: 1920×1080.</span>
              </div>
            </div>
          </div>

          {/* SectionCard: Informações de Contato */}
          <div className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5E2DD] flex items-center gap-2">
              <Phone className="h-4 w-4 text-primary" />
              <h2 className="font-tomato text-base font-semibold text-gray-900">Informações de Contato</h2>
            </div>
            <div className="px-5 py-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div className="space-y-1.5">
                  <Label htmlFor="phone" className="flex items-center gap-2 text-sm font-medium">
                    <Phone className="w-3.5 h-3.5 text-muted-foreground" />
                    Telefone
                  </Label>
                  <Input
                    id="phone"
                    name="cellphone"
                    value={formData.cellphone || ""}
                    onChange={handlePhoneChange}
                    placeholder="(11) 99999-9999"
                    className={`h-10 rounded-md border-[#E5E2DD] ${fieldErrors.cellphone ? "border-red-400 focus-visible:ring-red-400" : ""}`}
                  />
                  {fieldErrors.cellphone && <p className="text-xs text-red-500">{fieldErrors.cellphone}</p>}
                </div>
                <div className="space-y-3 md:col-span-3">
                  <Label className="flex items-center gap-2 text-sm font-medium">
                    <MapPin className="w-3.5 h-3.5 text-muted-foreground" />
                    Endereço do estabelecimento
                  </Label>
                  {!formData.address_street && formData.address && (
                    <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      Endereço atual cadastrado: <span className="font-medium">{formData.address}</span>. Preencha os campos abaixo
                      para detalhar rua e número.
                    </p>
                  )}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="address_street" className="text-xs text-muted-foreground">Rua</Label>
                      <Input
                        id="address_street"
                        name="address_street"
                        value={formData.address_street || ""}
                        onChange={handleInputChange}
                        maxLength={120}
                        placeholder="Ex: Major Barreto"
                        className={`h-10 rounded-md border-[#E5E2DD] ${fieldErrors.address_street ? "border-red-400" : ""}`}
                      />
                      {fieldErrors.address_street && <p className="text-xs text-red-500">{fieldErrors.address_street}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="address_number" className="text-xs text-muted-foreground">Número</Label>
                      <Input
                        id="address_number"
                        name="address_number"
                        value={formData.address_number || ""}
                        onChange={handleInputChange}
                        maxLength={20}
                        placeholder="Ex: 1602"
                        className={`h-10 rounded-md border-[#E5E2DD] ${fieldErrors.address_number ? "border-red-400" : ""}`}
                      />
                      {fieldErrors.address_number && <p className="text-xs text-red-500">{fieldErrors.address_number}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="address_complement" className="text-xs text-muted-foreground">Complemento (opcional)</Label>
                      <Input
                        id="address_complement"
                        name="address_complement"
                        value={formData.address_complement || ""}
                        onChange={handleInputChange}
                        maxLength={80}
                        placeholder="Sala, loja..."
                        className="h-10 rounded-md border-[#E5E2DD]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="address_neighborhood" className="text-xs text-muted-foreground">Bairro</Label>
                      <Input
                        id="address_neighborhood"
                        name="address_neighborhood"
                        value={formData.address_neighborhood || ""}
                        onChange={handleInputChange}
                        maxLength={120}
                        placeholder="Ex: Centro"
                        className={`h-10 rounded-md border-[#E5E2DD] ${fieldErrors.address_neighborhood ? "border-red-400" : ""}`}
                      />
                      {fieldErrors.address_neighborhood && <p className="text-xs text-red-500">{fieldErrors.address_neighborhood}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="address_city" className="text-xs text-muted-foreground">Cidade</Label>
                      <Input
                        id="address_city"
                        name="address_city"
                        value={formData.address_city || ""}
                        onChange={handleInputChange}
                        maxLength={120}
                        placeholder="Ex: Itapajé"
                        className={`h-10 rounded-md border-[#E5E2DD] ${fieldErrors.address_city ? "border-red-400" : ""}`}
                      />
                      {fieldErrors.address_city && <p className="text-xs text-red-500">{fieldErrors.address_city}</p>}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="address_state" className="text-xs text-muted-foreground">Estado (UF)</Label>
                      <Input
                        id="address_state"
                        name="address_state"
                        value={formData.address_state || ""}
                        onChange={handleInputChange}
                        maxLength={2}
                        placeholder="Ex: CE"
                        className={`h-10 rounded-md border-[#E5E2DD] uppercase ${fieldErrors.address_state ? "border-red-400" : ""}`}
                      />
                      {fieldErrors.address_state && <p className="text-xs text-red-500">{fieldErrors.address_state}</p>}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Exibido para clientes que escolherem retirada no estabelecimento. O pin no mapa (usado na taxa de entrega por km)
                    fica em Configurações &gt; Entrega.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="email" className="flex items-center gap-2 text-sm font-medium">
                    <Mail className="w-3.5 h-3.5 text-muted-foreground" />
                    E-mail de Contato
                  </Label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    value={formData.email || ""}
                    onChange={handleInputChange}
                    placeholder="contato@sualoja.com"
                    className="h-10 rounded-md border-[#E5E2DD]"
                  />
                </div>
              </div>
            </div>
          </div>

        </form>
      </div>
    </div>
  );
}
