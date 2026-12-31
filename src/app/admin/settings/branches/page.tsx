"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Building2,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileEdit,
  Globe,
  Info,
  Loader2,
  MapPin,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  RotateCcw,
  Save,
  ShieldAlert,
  Store,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/use-auth";
import { useActiveShop } from "@/contexts/active-shop-context";
import {
  shopGroupService,
  type BranchStatusValue,
  type GroupShopItem,
  type GroupShopsMeta,
  type ShopGroupAttributes,
} from "@/services/group-service";
import { BranchStatusBadge } from "@/components/admin/branches/branch-status-badge";
import {
  moveItem,
  slugify,
  validateGroupSlug,
  validateShopSlug,
} from "@/components/admin/branches/branch-utils";
import { usePhoneMask } from "@/hooks/use-phone-mask";

function extractError(error: unknown, fallback: string): string {
  const err = error as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error || err?.message || fallback;
}

export default function BranchesPage() {
  const router = useRouter();
  const { isMaster, refreshSession } = useAuth();
  const { activeShopId, switchShop } = useActiveShop();
  const { formatPhone } = usePhoneMask();

  const [group, setGroup] = useState<ShopGroupAttributes | null>(null);
  const [shops, setShops] = useState<GroupShopItem[]>([]);
  const [meta, setMeta] = useState<GroupShopsMeta>({
    active_shops_count: 0,
    max_auto_shops: 3,
    next_requires_approval: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Formulário de edição do grupo (nome / slug)
  const [groupName, setGroupName] = useState("");
  const [groupSlug, setGroupSlug] = useState("");
  const [groupSlugError, setGroupSlugError] = useState<string | null>(null);
  const [savingGroup, setSavingGroup] = useState(false);

  // Ações de linha
  const [busyShopId, setBusyShopId] = useState<number | null>(null);
  const [reordering, setReordering] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<GroupShopItem | null>(null);

  // Modal Nova Filial
  const [createOpen, setCreateOpen] = useState(false);
  const [branchName, setBranchName] = useState("");
  const [branchSlug, setBranchSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [branchPhone, setBranchPhone] = useState("");
  const [cloneFromShopId, setCloneFromShopId] = useState<string>("none");
  const [creating, setCreating] = useState(false);
  const [createErrors, setCreateErrors] = useState<{ name?: string; slug?: string }>({});

  const shopDomain =
    process.env.NEXT_PUBLIC_SHOP_DOMAIN ||
    (typeof window !== "undefined" ? window.location.origin : "https://versadelivery.com.br");

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [groupRes, shopsRes] = await Promise.all([
        shopGroupService.getGroup(),
        shopGroupService.getShops(),
      ]);
      const g = groupRes.data.attributes;
      setGroup(g);
      setGroupName(g.name);
      setGroupSlug(g.slug);
      setShops(shopsRes.data || []);
      if (shopsRes.meta) setMeta(shopsRes.meta);
    } catch (err) {
      setError(extractError(err, "Erro ao carregar filiais do grupo"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isMaster) {
      setLoading(false);
      return;
    }
    void loadData();
  }, [isMaster, loadData]);

  const existingSlugs = useMemo(
    () => shops.map((s) => s.attributes.slug),
    [shops],
  );

  const cloneableShops = useMemo(
    () => shops.filter((s) => s.attributes.status !== "archived"),
    [shops],
  );

  const groupDirty = Boolean(
    group && (groupName.trim() !== group.name || groupSlug.trim() !== group.slug),
  );

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) {
      toast.error("Informe o nome do grupo");
      return;
    }
    const slugErr = validateGroupSlug(groupSlug.trim());
    setGroupSlugError(slugErr);
    if (slugErr) {
      toast.error(slugErr);
      return;
    }
    try {
      setSavingGroup(true);
      const res = await shopGroupService.updateGroup({
        name: groupName.trim(),
        slug: groupSlug.trim(),
      });
      const updated = res.data.attributes;
      setGroup(updated);
      setGroupName(updated.name);
      setGroupSlug(updated.slug);
      await refreshSession();
      toast.success("Dados do grupo atualizados!");
    } catch (err) {
      toast.error(extractError(err, "Erro ao atualizar grupo"));
    } finally {
      setSavingGroup(false);
    }
  };

  const handleOpenCreateModal = () => {
    setBranchName("");
    setBranchSlug("");
    setSlugTouched(false);
    setBranchPhone("");
    setCloneFromShopId(cloneableShops[0] ? String(cloneableShops[0].attributes.id) : "none");
    setCreateErrors({});
    setCreateOpen(true);
  };

  const handleBranchNameChange = (value: string) => {
    setBranchName(value);
    if (!slugTouched) {
      setBranchSlug(slugify(value));
    }
    if (createErrors.name) setCreateErrors((prev) => ({ ...prev, name: undefined }));
  };

  const handleBranchSlugChange = (value: string) => {
    setSlugTouched(true);
    const normalized = slugify(value);
    setBranchSlug(normalized);
    setCreateErrors((prev) => ({
      ...prev,
      slug: validateShopSlug(normalized, existingSlugs) ?? undefined,
    }));
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = branchName.trim();
    const trimmedSlug = branchSlug.trim();
    const errs: { name?: string; slug?: string } = {};

    if (!trimmedName) errs.name = "Informe o nome da filial";
    const slugErr = validateShopSlug(trimmedSlug, existingSlugs);
    if (slugErr) errs.slug = slugErr;

    setCreateErrors(errs);
    if (Object.keys(errs).length > 0) return;

    try {
      setCreating(true);
      const res = await shopGroupService.createBranch({
        name: trimmedName,
        slug: trimmedSlug,
        ...(branchPhone.trim() ? { cellphone: branchPhone.trim() } : {}),
        ...(cloneFromShopId !== "none" ? { clone_from_shop_id: Number(cloneFromShopId) } : {}),
      });

      if (res.meta) setMeta(res.meta);
      if (res.data) {
        setShops((prev) => {
          const exists = prev.some((item) => item.attributes.id === res.data.attributes.id);
          return exists ? prev.map((item) => (item.attributes.id === res.data.attributes.id ? res.data : item)) : [...prev, res.data];
        });
      }
      setCreateOpen(false);
      await Promise.all([loadData(), refreshSession()]);

      if (res.requires_approval) {
        toast.info(
          "Filial criada e enviada para aprovação do Super Admin! Assim que aprovada, você poderá revisá-la e publicá-la.",
          { duration: 6000 },
        );
      } else {
        toast.success(
          res.cloned_from_shop_id
            ? "Filial criada com catálogo clonado! Revise endereço, WhatsApp e horários antes de publicar."
            : "Filial criada como rascunho! Complete o cadastro antes de publicar.",
        );
      }
    } catch (err) {
      toast.error(extractError(err, "Erro ao criar filial"));
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (shop: GroupShopItem, nextStatus: BranchStatusValue) => {
    const id = shop.attributes.id;
    try {
      setBusyShopId(id);
      const res = await shopGroupService.updateBranchStatus(id, nextStatus);
      setShops((prev) => prev.map((item) => (item.attributes.id === id ? res.data : item)));
      if (res.meta) setMeta(res.meta);
      await refreshSession();

      const labels: Record<BranchStatusValue, string> = {
        published: "Filial publicada!",
        paused: "Filial pausada.",
        draft: "Filial movida para rascunho.",
        archived: "Filial arquivada.",
      };
      toast.success(labels[nextStatus]);
    } catch (err) {
      toast.error(extractError(err, "Não foi possível alterar o status da filial"));
    } finally {
      setBusyShopId(null);
    }
  };

  const handleMove = async (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= shops.length) return;

    const previous = shops;
    const reordered = moveItem(shops, index, targetIndex);
    setShops(reordered);

    try {
      setReordering(true);
      const res = await shopGroupService.reorderBranches(
        reordered.map((s) => s.attributes.id),
      );
      setShops(res.data || reordered);
      await refreshSession();
      toast.success("Ordem das filiais atualizada");
    } catch (err) {
      setShops(previous);
      toast.error(extractError(err, "Erro ao reordenar filiais"));
    } finally {
      setReordering(false);
    }
  };

  const handleSwitchAndManage = (shop: GroupShopItem) => {
    const ok = switchShop(shop.attributes.id);
    if (!ok) return;
    if (shop.attributes.status === "draft" || shop.attributes.needs_review) {
      router.push("/admin/settings/general");
    } else {
      router.push("/admin");
    }
  };

  const handleCopyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copiado!");
    } catch {
      toast.error("Não foi possível copiar o link");
    }
  };

  if (!isMaster) {
    return (
      <div className="min-h-screen bg-[#FAF9F7]">
        <div className="bg-white border-b border-[#E5E2DD]">
          <div className="max-w-[1920px] mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
            <Link
              href="/admin/settings"
              className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900 transition-colors"
            >
              <ArrowLeft className="w-5 h-5" />
              <span className="text-sm font-medium hidden sm:block">Voltar</span>
            </Link>
            <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
            <h1 className="font-tomato text-base sm:text-lg font-bold text-gray-900">Filiais</h1>
          </div>
        </div>
        <div className="max-w-lg mx-auto px-4 py-16 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="font-tomato text-lg font-bold text-gray-900">Acesso restrito ao Proprietário</h2>
          <p className="text-sm text-muted-foreground">
            Apenas o proprietário Master do grupo pode criar, publicar, reordenar ou arquivar filiais.
          </p>
          <Button asChild variant="outline">
            <Link href="/admin/settings">Voltar para Configurações</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      {/* Header padrão */}
      <div className="bg-white border-b border-[#E5E2DD]">
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16 gap-3">
            <div className="flex items-center gap-4 min-w-0">
              <Link
                href="/admin/settings"
                className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900 transition-colors"
              >
                <ArrowLeft className="w-5 h-5" />
                <span className="text-sm font-medium hidden sm:block">Voltar</span>
              </Link>
              <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
              <h1 className="font-tomato text-base sm:text-lg font-bold text-gray-900 truncate">
                Filiais & Grupo
              </h1>
            </div>
            <Button
              onClick={handleOpenCreateModal}
              disabled={loading || creating}
              data-testid="new-branch-button"
              className="rounded-md bg-primary text-white hover:bg-primary/90 gap-2 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Nova filial
            </Button>
          </div>
        </div>
      </div>

      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <div className="bg-white rounded-md border border-[#E5E2DD] p-8 text-center space-y-3">
            <AlertTriangle className="h-8 w-8 text-red-500 mx-auto" />
            <p className="text-sm text-red-600">{error}</p>
            <Button variant="outline" onClick={loadData}>Tentar novamente</Button>
          </div>
        ) : (
          <>
            {/* Card: Dados do Grupo */}
            {group && (
              <section className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E5E2DD] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe className="h-4 w-4 text-primary" />
                    <h2 className="font-tomato text-base font-semibold text-gray-900">
                      Identidade e Link do Grupo
                    </h2>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {meta.active_shops_count} de {meta.max_auto_shops} lojas com criação automática
                  </span>
                </div>
                <form onSubmit={handleSaveGroup} className="px-5 py-5 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="group-name" className="text-sm font-medium">
                        Nome da marca / grupo
                      </Label>
                      <Input
                        id="group-name"
                        value={groupName}
                        onChange={(e) => setGroupName(e.target.value)}
                        placeholder="Ex: Casa do Sertanejo"
                        className="h-10 rounded-md border-[#E5E2DD]"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="group-slug" className="text-sm font-medium">
                        Link principal do grupo
                      </Label>
                      <div
                        className={`flex h-10 overflow-hidden rounded-md border bg-white focus-within:ring-1 focus-within:ring-primary ${
                          groupSlugError ? "border-red-400" : "border-[#E5E2DD]"
                        }`}
                      >
                        <span className="hidden sm:flex items-center border-r border-[#E5E2DD] bg-[#F7F6F3] px-3 text-xs text-muted-foreground">
                          {shopDomain.replace(/^https?:\/\//, "")}/
                        </span>
                        <Input
                          id="group-slug"
                          value={groupSlug}
                          onChange={(e) => {
                            const next = slugify(e.target.value);
                            setGroupSlug(next);
                            setGroupSlugError(validateGroupSlug(next));
                          }}
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          className="h-full rounded-none border-0 shadow-none focus-visible:ring-0"
                        />
                      </div>
                      {groupSlugError ? (
                        <p className="text-xs text-red-500">{groupSlugError}</p>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Link único para seus clientes escolherem a filial. Links antigos continuam funcionando.
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-mono bg-[#FAF9F7] border border-[#E5E2DD] rounded px-2 py-1">
                        {shopDomain}/{group.slug}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyLink(`${shopDomain}/${group.slug}`)}
                        className="inline-flex items-center gap-1 text-primary hover:underline cursor-pointer"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copiar
                      </button>
                      <a
                        href={`${shopDomain}/${group.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline"
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Abrir
                      </a>
                    </div>
                    <Button
                      type="submit"
                      disabled={!groupDirty || savingGroup || !!groupSlugError}
                      className="rounded-md bg-primary text-white hover:bg-primary/90 gap-2 cursor-pointer"
                    >
                      {savingGroup ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      Salvar grupo
                    </Button>
                  </div>
                </form>
              </section>
            )}

            {/* Aviso quando atingir o limite automático */}
            {meta.next_requires_approval && (
              <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 flex items-start gap-3 text-sm text-amber-900">
                <Info className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Aprovação necessária a partir da 4ª unidade ativa</p>
                  <p className="text-xs text-amber-800 mt-0.5">
                    Você já possui {meta.active_shops_count} filiais não arquivadas. Novas unidades ainda podem ser criadas normalmente e ficarão aguardando aprovação rápida do Super Admin antes de serem publicadas.
                  </p>
                </div>
              </div>
            )}

            {/* Card: Lista de Filiais */}
            <section className="bg-white rounded-md border border-[#E5E2DD] overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E5E2DD] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-primary" />
                  <h2 className="font-tomato text-base font-semibold text-gray-900">
                    Unidades do Grupo ({shops.length})
                  </h2>
                </div>
                <p className="text-xs text-muted-foreground">
                  A ordem abaixo define como as unidades aparecem para os clientes na tela de escolha de loja.
                </p>
              </div>

              <div className="divide-y divide-[#E5E2DD]">
                {shops.map((shopItem, idx) => {
                  const s = shopItem.attributes;
                  const isActive = s.id === activeShopId;
                  const busy = busyShopId === s.id;
                  const blockReason = s.blocked_reason || s.block_reason;
                  const directUrl = group ? `${shopDomain}/${group.slug}/${s.slug}` : `${shopDomain}/${s.slug}`;
                  const canManage = s.approved && !s.blocked;

                  return (
                    <div
                      key={s.id}
                      data-testid={`branch-row-${s.id}`}
                      className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FAF9F7]/70 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {/* Botões de reordenação */}
                        <div className="flex flex-col gap-1 pt-0.5 shrink-0">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            disabled={idx === 0 || reordering}
                            onClick={() => handleMove(idx, -1)}
                            aria-label={`Mover ${s.name} para cima`}
                            className="h-7 w-7 rounded border-[#E5E2DD] cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            disabled={idx === shops.length - 1 || reordering}
                            onClick={() => handleMove(idx, 1)}
                            aria-label={`Mover ${s.name} para baixo`}
                            className="h-7 w-7 rounded border-[#E5E2DD] cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </Button>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-gray-900">{s.name}</span>
                            <BranchStatusBadge shop={s} />
                            {isActive && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                                <CheckCircle2 className="h-3 w-3" />
                                Em uso agora
                              </span>
                            )}
                            {s.needs_review && s.status !== "archived" && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                                <AlertTriangle className="h-3 w-3" />
                                Revise endereço/WhatsApp
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            {s.address ? (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 shrink-0" />
                                {s.address}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-amber-700">
                                <MapPin className="h-3.5 w-3.5 shrink-0" />
                                Endereço ainda não cadastrado
                              </span>
                            )}
                            {s.cellphone && (
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3.5 w-3.5 shrink-0" />
                                {s.cellphone}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span className="font-mono text-[11px] bg-[#FAF9F7] border border-[#E5E2DD] rounded px-1.5 py-0.5">
                              /{group?.slug}/{s.slug}
                            </span>
                            {s.status === "published" && s.approved && !s.blocked && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleCopyLink(directUrl)}
                                  className="inline-flex items-center gap-1 text-primary hover:underline cursor-pointer"
                                >
                                  <Copy className="h-3 w-3" /> Copiar link
                                </button>
                                <a
                                  href={directUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-primary hover:underline"
                                >
                                  <ExternalLink className="h-3 w-3" /> Ver cardápio
                                </a>
                              </>
                            )}
                          </div>

                          {s.blocked && blockReason && (
                            <p className="text-xs text-red-600">Motivo do bloqueio: {blockReason}</p>
                          )}
                        </div>
                      </div>

                      {/* Ações */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0 pl-10 lg:pl-0">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!canManage || busy}
                          onClick={() => handleSwitchAndManage(shopItem)}
                          className="h-8 rounded-md border-gray-300 cursor-pointer gap-1.5"
                        >
                          <Store className="h-3.5 w-3.5" />
                          {isActive ? "Configurar" : "Acessar painel"}
                        </Button>

                        {(s.status === "draft" || s.status === "paused") && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={!canManage || busy}
                            onClick={() => handleStatusChange(shopItem, "published")}
                            className="h-8 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer gap-1.5"
                          >
                            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlayCircle className="h-3.5 w-3.5" />}
                            Publicar
                          </Button>
                        )}

                        {s.status === "published" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleStatusChange(shopItem, "paused")}
                            className="h-8 rounded-md border-amber-400 text-amber-700 hover:bg-amber-50 cursor-pointer gap-1.5"
                          >
                            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PauseCircle className="h-3.5 w-3.5" />}
                            Pausar
                          </Button>
                        )}

                        {(s.status === "published" || s.status === "paused") && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleStatusChange(shopItem, "draft")}
                            className="h-8 rounded-md border-gray-300 cursor-pointer gap-1.5"
                          >
                            <FileEdit className="h-3.5 w-3.5" />
                            Rascunho
                          </Button>
                        )}

                        {s.status !== "archived" ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy || shops.filter((x) => x.attributes.status !== "archived").length <= 1}
                            onClick={() => setArchiveTarget(shopItem)}
                            className="h-8 rounded-md border-red-300 text-red-600 hover:bg-red-50 cursor-pointer gap-1.5"
                          >
                            <Archive className="h-3.5 w-3.5" />
                            Arquivar
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleStatusChange(shopItem, "draft")}
                            className="h-8 rounded-md border-gray-300 cursor-pointer gap-1.5"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Restaurar
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
      </div>

      {/* Modal: Nova Filial */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg bg-white border-[#E5E2DD]">
          <DialogHeader>
            <DialogTitle className="font-tomato flex items-center gap-2">
              <Building2 className="h-5 w-5 text-primary" />
              Nova Filial
            </DialogTitle>
            <DialogDescription>
              Crie uma nova unidade dentro do grupo <strong>{group?.name}</strong>. Ela nascerá como rascunho até você publicar.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateBranch} className="space-y-4">
            {meta.next_requires_approval && (
              <div className="rounded-md border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Aprovação do Super Admin necessária</p>
                  <p className="mt-0.5">
                    Como você já possui {meta.active_shops_count} unidades ativas, esta {meta.active_shops_count + 1}ª filial será criada como aguardando aprovação do administrador.
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="branch-name" className="text-sm font-medium">
                Nome da filial <span className="text-red-500">*</span>
              </Label>
              <Input
                id="branch-name"
                value={branchName}
                onChange={(e) => handleBranchNameChange(e.target.value)}
                placeholder="Ex: Unidade Centro"
                className={`h-10 rounded-md border-[#E5E2DD] ${createErrors.name ? "border-red-400" : ""}`}
                disabled={creating}
              />
              {createErrors.name && <p className="text-xs text-red-500">{createErrors.name}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="branch-slug" className="text-sm font-medium">
                Link da filial <span className="text-red-500">*</span>
              </Label>
              <div
                className={`flex h-10 overflow-hidden rounded-md border bg-white focus-within:ring-1 focus-within:ring-primary ${
                  createErrors.slug ? "border-red-400" : "border-[#E5E2DD]"
                }`}
              >
                <span className="flex items-center border-r border-[#E5E2DD] bg-[#F7F6F3] px-2.5 text-xs text-muted-foreground max-w-[180px] truncate">
                  /{group?.slug || "grupo"}/
                </span>
                <Input
                  id="branch-slug"
                  value={branchSlug}
                  onChange={(e) => handleBranchSlugChange(e.target.value)}
                  placeholder="unidade-centro"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  disabled={creating}
                  className="h-full rounded-none border-0 shadow-none focus-visible:ring-0"
                />
              </div>
              {createErrors.slug ? (
                <p className="text-xs text-red-500">{createErrors.slug}</p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Link direto: {shopDomain}/{group?.slug || "grupo"}/{branchSlug || "unidade"}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="branch-phone" className="text-sm font-medium">
                WhatsApp / Telefone <span className="text-xs font-normal text-muted-foreground">(opcional)</span>
              </Label>
              <Input
                id="branch-phone"
                type="tel"
                value={branchPhone}
                onChange={(e) => setBranchPhone(formatPhone(e.target.value))}
                placeholder="(85) 99999-9999"
                disabled={creating}
                className="h-10 rounded-md border-[#E5E2DD]"
              />
              <p className="text-xs text-muted-foreground">
                Você pode usar o mesmo WhatsApp de outra unidade do grupo ou um número exclusivo.
              </p>
            </div>

            {cloneableShops.length > 0 && (
              <div className="space-y-1.5">
                <Label className="text-sm font-medium">
                  Clonar catálogo e configurações de uma loja existente
                </Label>
                <Select value={cloneFromShopId} onValueChange={setCloneFromShopId} disabled={creating}>
                  <SelectTrigger className="h-10 rounded-md border-[#E5E2DD] bg-white cursor-pointer">
                    <SelectValue placeholder="Escolha a origem" />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-[#E5E2DD]">
                    <SelectItem value="none">Não clonar (começar do zero)</SelectItem>
                    {cloneableShops.map((unit) => (
                      <SelectItem key={unit.attributes.id} value={String(unit.attributes.id)}>
                        Clonar de: {unit.attributes.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Clona categorias, produtos (com imagens), complementos, horários, fluxo e impressora. Pedidos, clientes, caixa, equipe e chaves de pagamento não são copiados.
                </p>
              </div>
            )}

            <div className="rounded-md border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900 flex items-start gap-2.5">
              <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
              <p>
                <strong>Lembrete importante:</strong> antes de publicar a nova filial, revise o <strong>endereço</strong>, o <strong>pin no mapa</strong> (para taxa por km), o <strong>WhatsApp</strong> e os <strong>horários de funcionamento</strong> da unidade.
              </p>
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
                className="cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={creating}
                className="bg-primary text-white hover:bg-primary/90 gap-2 cursor-pointer"
              >
                {creating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Criando filial...
                  </>
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    Criar filial
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirmação de arquivamento */}
      <AlertDialog open={!!archiveTarget} onOpenChange={(open) => !open && setArchiveTarget(null)}>
        <AlertDialogContent className="bg-white border-[#E5E2DD]">
          <AlertDialogHeader>
            <AlertDialogTitle>Arquivar filial {archiveTarget?.attributes.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              A filial deixará de aparecer para os clientes e não contará no limite de unidades ativas. O histórico de pedidos será preservado e você poderá restaurá-la depois.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="cursor-pointer">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700 text-white cursor-pointer"
              onClick={() => {
                if (archiveTarget) {
                  void handleStatusChange(archiveTarget, "archived");
                  setArchiveTarget(null);
                }
              }}
            >
              Arquivar filial
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
