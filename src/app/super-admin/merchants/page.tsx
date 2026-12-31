"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Store,
  Loader2,
  CheckCircle,
  Clock,
  XCircle,
  LogIn,
  UserPlus,
  Ban,
  Pencil,
  LockOpen,
  Building2,
  AlertTriangle,
} from "lucide-react";
import { API_BASE_URL } from "@/api/routes";
import {
  getSuperAdminToken,
  getSuperAdminImpersonationToken,
  setSuperAdminImpersonationToken,
} from "@/lib/auth";
import { toast } from "sonner";
import { impersonateShop } from "@/services/auth-service";
import { useAuth } from "@/hooks/use-auth";
import { fetchSuperAdminGroups, type SuperAdminGroup } from "@/services/super-admin-shops";
import {
  actionClass,
  dangerActionClass,
  EMPTY_VALUE,
  EmptyState,
  ErrorState,
  errorText,
  headClass,
  InfoRow,
  LoadingState,
  MobileCard,
  MobileList,
  Panel,
  rowClass,
  StatCard,
  StatusTag,
  SuperAdminPage,
} from "@/components/super-admin/ui";
import { BlockShopDialog } from "./block-shop-dialog";
import { EditShopDialog } from "./edit-shop-dialog";
import { ReferrerDialog } from "./referrer-dialog";
import type { Shop } from "./shop-forms";

const formatDate = (date: string) => new Date(date).toLocaleDateString("pt-BR");
const formatCurrency = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);

const OPERATIONAL_STATUS_LABEL: Record<string, string> = {
  draft: "Rascunho",
  published: "Publicada",
  paused: "Pausada",
  archived: "Arquivada",
};

type ShopFilter = "all" | "pending_branch" | "pending" | "approved" | "blocked";
type ViewMode = "shops" | "groups";

function ShopStatus({ shop }: { shop: Shop }) {
  const opStatus = shop.attributes.status;
  return (
    <>
      {shop.attributes.blocked_at ? (
        <StatusTag tone="red">Bloqueada</StatusTag>
      ) : shop.attributes.pending_branch_approval ? (
        <StatusTag tone="amber">4ª+ filial pendente</StatusTag>
      ) : (
        <StatusTag tone={shop.attributes.approved ? "green" : "amber"}>
          {shop.attributes.approved ? "Aprovado" : "Pendente"}
        </StatusTag>
      )}
      {opStatus && opStatus !== "published" && (
        <StatusTag tone={opStatus === "paused" ? "amber" : "gray"}>
          {OPERATIONAL_STATUS_LABEL[opStatus] ?? opStatus}
        </StatusTag>
      )}
      {shop.attributes.billing_delinquent && <StatusTag tone="red">Inadimplente</StatusTag>}
    </>
  );
}

function Referrer({ shop, onAdd }: { shop: Shop; onAdd: () => void }) {
  if (!shop.attributes.referred_by) {
    return (
      <Button variant="outline" size="sm" className={actionClass} onClick={onAdd} aria-label="Adicionar indicador">
        <UserPlus className="h-4 w-4" />Adicionar
      </Button>
    );
  }
  return (
    <span className="font-medium text-emerald-700">
      <UserPlus className="mr-1.5 inline h-3.5 w-3.5 text-emerald-600" />
      {shop.attributes.referred_by.name}
    </span>
  );
}

function MerchantsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { applySession } = useAuth();

  const initialFilter = (searchParams.get("filter") as ShopFilter | null) ?? "all";
  const [shops, setShops] = useState<Shop[]>([]);
  const [groups, setGroups] = useState<SuperAdminGroup[]>([]);
  const [filter, setFilter] = useState<ShopFilter>(
    ["all", "pending_branch", "pending", "approved", "blocked"].includes(initialFilter)
      ? initialFilter
      : "all",
  );
  const [viewMode, setViewMode] = useState<ViewMode>("shops");
  const [isLoading, setIsLoading] = useState(true);
  const [loadingShopId, setLoadingShopId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<{ type: "edit" | "block" | "referrer"; shop: Shop } | null>(null);

  const fetchData = async () => {
    try {
      const token = getSuperAdminToken();
      const [shopsRes, groupsData] = await Promise.all([
        fetch(`${API_BASE_URL}/super_admins/shops`, {
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
        }),
        fetchSuperAdminGroups().catch(() => [] as SuperAdminGroup[]),
      ]);

      if (!shopsRes.ok) {
        throw new Error("Erro ao carregar as lojas");
      }

      const data = await shopsRes.json();
      setShops(data.data || []);
      setGroups(groupsData);
      setError(null);
    } catch (err) {
      setError(errorText(err, "Erro ao carregar as lojas"));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const retry = () => {
    setError(null);
    setIsLoading(true);
    fetchData();
  };

  const handleApprove = async (shopId: string) => {
    setLoadingShopId(shopId);
    try {
      const token = getSuperAdminToken();
      const response = await fetch(`${API_BASE_URL}/super_admins/shops/${shopId}/approve`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error("Erro ao aprovar a loja");
      }

      toast.success("Loja aprovada com sucesso");
      await fetchData();
    } catch (err) {
      toast.error(errorText(err, "Erro ao aprovar a loja"));
    } finally {
      setLoadingShopId(null);
    }
  };

  const handleDisapprove = async (shopId: string) => {
    setLoadingShopId(shopId);
    try {
      const token = getSuperAdminToken();
      const response = await fetch(`${API_BASE_URL}/super_admins/shops/${shopId}/disapprove`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error("Erro ao desativar a loja");
      }

      toast.success("Loja desativada com sucesso");
      await fetchData();
    } catch (err) {
      toast.error(errorText(err, "Erro ao desativar a loja"));
    } finally {
      setLoadingShopId(null);
    }
  };

  const handleImpersonate = async (shopId: string) => {
    setLoadingShopId(shopId);
    try {
      const superAdminToken = getSuperAdminToken();
      const returnToken = getSuperAdminImpersonationToken();

      if (!returnToken && superAdminToken) {
        setSuperAdminImpersonationToken(superAdminToken);
      }

      const response = await impersonateShop(shopId, superAdminToken || "");
      // Outra loja, mesma aba: applySession limpa o QueryClient e reconecta os canais antes de trocar de unidade
      applySession(response.token, response.user, response.activeShopId);
      toast.success("Sessão aberta na unidade selecionada");
      router.push('/admin');
    } catch (err) {
      toast.error(errorText(err, "Erro ao entrar na loja"));
    } finally {
      setLoadingShopId(null);
    }
  };

  const shopById = useMemo(
    () => new Map(shops.map((s) => [s.attributes.id, s])),
    [shops],
  );

  const groupSizeById = useMemo(() => {
    const counts = new Map<number, number>();
    for (const s of shops) {
      if (s.attributes.group_id) {
        counts.set(s.attributes.group_id, (counts.get(s.attributes.group_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [shops]);

  const filteredShops = useMemo(() => {
    return shops.filter((s) => {
      if (filter === "pending_branch") return Boolean(s.attributes.pending_branch_approval);
      if (filter === "pending") return !s.attributes.approved && !s.attributes.blocked_at;
      if (filter === "approved") return Boolean(s.attributes.approved) && !s.attributes.blocked_at;
      if (filter === "blocked") return Boolean(s.attributes.blocked_at);
      return true;
    });
  }, [shops, filter]);

  const renderActions = (shop: Shop) => {
    const busy = loadingShopId === shop.id;
    const spinner = <Loader2 className="h-4 w-4 animate-spin" />;
    return (
      <>
        <Button
          variant="outline"
          size="sm"
          className={actionClass}
          onClick={() => handleImpersonate(shop.id)}
          disabled={busy || !shop.attributes.owner}
          aria-label={busy ? "Entrar" : undefined}
        >
          {busy ? spinner : <><LogIn className="h-4 w-4" />Entrar</>}
        </Button>
        {shop.attributes.blocked_at ? null : shop.attributes.approved ? (
          <Button
            variant="outline"
            size="sm"
            className={dangerActionClass}
            onClick={() => handleDisapprove(shop.id)}
            disabled={busy}
            aria-label={busy ? "Desativar" : undefined}
          >
            {busy ? spinner : <><XCircle className="h-4 w-4" />Desativar</>}
          </Button>
        ) : (
          <Button
            size="sm"
            className="h-8 px-2.5 text-sm rounded-md cursor-pointer"
            onClick={() => handleApprove(shop.id)}
            disabled={busy}
            aria-label={busy ? "Aprovar" : undefined}
          >
            {busy ? spinner : <><CheckCircle className="h-4 w-4" />Aprovar</>}
          </Button>
        )}
        <Button variant="outline" size="sm" className={actionClass} onClick={() => setModal({ type: "edit", shop })} disabled={busy}>
          <Pencil className="h-4 w-4" />Editar
        </Button>
        <Button
          variant="outline"
          size="sm"
          className={shop.attributes.blocked_at ? actionClass : dangerActionClass}
          onClick={() => setModal({ type: "block", shop })}
          disabled={busy}
        >
          {shop.attributes.blocked_at ? <><LockOpen className="h-4 w-4" />Desbloquear</> : <><Ban className="h-4 w-4" />Bloquear</>}
        </Button>
      </>
    );
  };

  const ready = !isLoading && !error;
  const pendingCount = shops.filter(s => !s.attributes.approved && !s.attributes.blocked_at).length;
  const pendingBranchCount = shops.filter(s => s.attributes.pending_branch_approval).length;
  const approvedCount = shops.filter(s => s.attributes.approved).length;
  const blockedCount = shops.filter(s => s.attributes.blocked_at).length;
  const dialogProps = { onClose: () => setModal(null), onSaved: fetchData };

  return (
    <SuperAdminPage title="Lojas & Grupos">
      {ready && pendingBranchCount > 0 && (
        <div
          data-testid="pending-branch-banner"
          className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-400 bg-amber-50 px-4 py-3"
        >
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
            <p className="text-sm text-amber-900">
              <span className="font-semibold">
                {pendingBranchCount}{" "}
                {pendingBranchCount === 1
                  ? "filial (4ª+ unidade) aguarda"
                  : "filiais (4ª+ unidades) aguardam"}
              </span>{" "}
              aprovação manual.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setViewMode("shops");
              setFilter(filter === "pending_branch" ? "all" : "pending_branch");
            }}
            className="h-8 border-amber-400 bg-white text-amber-800 hover:bg-amber-100 cursor-pointer"
          >
            {filter === "pending_branch" ? "Mostrar todas" : "Filtrar 4ª+ filiais"}
          </Button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <StatCard
          label="Total de lojas"
          value={ready ? shops.length : EMPTY_VALUE}
          hint={ready && groups.length > 0 ? `${groups.length} grupo(s)` : undefined}
          icon={Store}
        />
        <StatCard label="Aprovadas" value={ready ? approvedCount : EMPTY_VALUE} icon={CheckCircle} iconClass="text-green-600" valueClass="text-green-600" />
        <StatCard label="Pendentes" value={ready ? pendingCount : EMPTY_VALUE} icon={Clock} iconClass="text-amber-600" valueClass="text-amber-600" />
        <StatCard
          label="4ª+ filiais pendentes"
          value={ready ? pendingBranchCount : EMPTY_VALUE}
          icon={Building2}
          iconClass="text-orange-600"
          valueClass={pendingBranchCount > 0 ? "text-orange-600" : "text-gray-900"}
        />
        <StatCard label="Bloqueadas" value={ready ? blockedCount : EMPTY_VALUE} icon={Ban} iconClass="text-red-600" valueClass="text-red-600" />
      </div>

      <Panel
        title={viewMode === "groups" ? `Grupos (${groups.length})` : `Lojas (${filteredShops.length})`}
        icon={viewMode === "groups" ? Building2 : Store}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md border border-[#E5E2DD] bg-[#FAF9F7] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("shops")}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  viewMode === "shops" ? "bg-white text-gray-900 shadow-xs" : "text-muted-foreground hover:text-gray-900"
                }`}
              >
                Lojas
              </button>
              <button
                type="button"
                onClick={() => setViewMode("groups")}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                  viewMode === "groups" ? "bg-white text-gray-900 shadow-xs" : "text-muted-foreground hover:text-gray-900"
                }`}
              >
                Por grupo ({groups.length})
              </button>
            </div>

            {viewMode === "shops" && (
              <Select value={filter} onValueChange={(v) => setFilter(v as ShopFilter)}>
                <SelectTrigger className="w-[200px] h-9 rounded-md border-[#E5E2DD] bg-white" aria-label="Filtrar lojas">
                  <SelectValue placeholder="Filtrar status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas ({shops.length})</SelectItem>
                  <SelectItem value="pending_branch">4ª+ filiais pendentes ({pendingBranchCount})</SelectItem>
                  <SelectItem value="pending">Pendentes ({pendingCount})</SelectItem>
                  <SelectItem value="approved">Aprovadas ({approvedCount})</SelectItem>
                  <SelectItem value="blocked">Bloqueadas ({blockedCount})</SelectItem>
                </SelectContent>
              </Select>
            )}
          </div>
        }
      >
        {isLoading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={retry} />
        ) : viewMode === "groups" ? (
          groups.length === 0 ? (
            <EmptyState icon={Building2}>Nenhum grupo cadastrado</EmptyState>
          ) : (
            <div className="divide-y divide-[#E5E2DD]">
              {groups.map((grp) => (
                <div key={grp.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Building2 className="h-4 w-4 text-primary shrink-0" />
                        <h3 className="font-tomato text-base font-semibold text-gray-900">{grp.name}</h3>
                        <span className="font-mono text-xs text-muted-foreground bg-[#FAF9F7] border border-[#E5E2DD] rounded px-1.5 py-0.5">
                          /{grp.slug}
                        </span>
                        <StatusTag tone="blue">
                          {grp.shops.length} {grp.shops.length === 1 ? "loja" : "lojas"}
                        </StatusTag>
                        {grp.billing_delinquent && <StatusTag tone="red">Grupo inadimplente</StatusTag>}
                      </div>
                      {grp.owner && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Proprietário: <span className="font-medium text-gray-700">{grp.owner.name}</span> ({grp.owner.email})
                        </p>
                      )}
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="text-xs text-muted-foreground">Faturamento do mês (grupo)</p>
                      <p className="text-sm font-bold text-gray-900">
                        {formatCurrency(grp.current_month_revenue || 0)}
                      </p>
                    </div>
                  </div>

                  <div className="grid gap-2 pl-0 sm:pl-6">
                    {grp.shops.map((branch) => {
                      const fullShop = shopById.get(branch.id);
                      return (
                        <div
                          key={branch.id}
                          className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] px-3.5 py-2.5"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-gray-900">{branch.name}</span>
                              <span className="font-mono text-[11px] text-muted-foreground">/{grp.slug}/{branch.slug}</span>
                              {fullShop && <ShopStatus shop={fullShop} />}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              {branch.address || "Endereço não informado"}
                              {branch.cellphone ? ` · ${branch.cellphone}` : ""}
                            </p>
                          </div>
                          {fullShop && (
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              {renderActions(fullShop)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : filteredShops.length === 0 ? (
          <EmptyState icon={Store}>Nenhuma loja encontrada para este filtro</EmptyState>
        ) : (
          <>
            <div className="hidden xl:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#FAF9F7]">
                    <TableHead className={headClass}>Loja / Grupo</TableHead>
                    <TableHead className={headClass}>Proprietário</TableHead>
                    <TableHead className={headClass}>Telefone</TableHead>
                    <TableHead className={headClass}>Indicada por</TableHead>
                    <TableHead className={headClass}>Status</TableHead>
                    <TableHead className={headClass}>Criado em</TableHead>
                    <TableHead className={`${headClass} text-right`}>Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredShops.map((shop) => {
                    const groupCount = shop.attributes.group_id ? (groupSizeById.get(shop.attributes.group_id) ?? 1) : 1;
                    return (
                      <TableRow key={shop.id} className={rowClass}>
                        <TableCell className="py-3 text-sm font-medium">
                          <div className="max-w-[210px] whitespace-normal break-words space-y-1">
                            <div>{shop.attributes.name}</div>
                            {shop.attributes.group_name && (
                              <div className="flex flex-wrap items-center gap-1.5 text-xs font-normal text-muted-foreground">
                                <span className="inline-flex items-center gap-1 rounded border border-[#E5E2DD] bg-[#FAF9F7] px-1.5 py-0.5 text-[11px] font-medium text-gray-700">
                                  <Building2 className="h-3 w-3 text-primary" />
                                  {shop.attributes.group_name}
                                  {groupCount > 1 ? ` (${groupCount})` : ""}
                                </span>
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="py-3 text-sm">
                          {shop.attributes.owner ? (
                            <div className="max-w-[200px] whitespace-normal break-words">
                              <p className="font-medium">{shop.attributes.owner.name}</p>
                              <p className="text-muted-foreground">{shop.attributes.owner.email}</p>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">-</span>
                          )}
                        </TableCell>
                        <TableCell className="py-3 text-sm">{shop.attributes.cellphone}</TableCell>
                        <TableCell className="py-3 text-sm">
                          <div className="max-w-[180px] whitespace-normal break-words">
                            <Referrer shop={shop} onAdd={() => setModal({ type: "referrer", shop })} />
                          </div>
                        </TableCell>
                        <TableCell className="py-3 text-sm">
                          <div className="flex flex-col items-start gap-1">
                            <ShopStatus shop={shop} />
                            {shop.attributes.blocked_at && (
                              <p className="max-w-[180px] whitespace-normal text-xs text-muted-foreground [overflow-wrap:anywhere]">
                                {shop.attributes.blocked_reason}
                              </p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="py-3 text-sm">{formatDate(shop.attributes.created_at)}</TableCell>
                        <TableCell className="py-3 text-sm">
                          <div className="ml-auto flex max-w-[230px] flex-wrap justify-end gap-2">{renderActions(shop)}</div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <MobileList>
              {filteredShops.map((shop) => (
                <MobileCard
                  key={shop.id}
                  title={shop.attributes.name}
                  tags={<ShopStatus shop={shop} />}
                  actions={renderActions(shop)}
                >
                  {shop.attributes.group_name && (
                    <InfoRow label="Grupo">{shop.attributes.group_name}</InfoRow>
                  )}
                  <InfoRow label="Proprietário">{shop.attributes.owner?.name ?? "-"}</InfoRow>
                  {shop.attributes.owner && <InfoRow label="E-mail">{shop.attributes.owner.email}</InfoRow>}
                  <InfoRow label="Telefone">{shop.attributes.cellphone}</InfoRow>
                  <InfoRow label="Indicada por"><Referrer shop={shop} onAdd={() => setModal({ type: "referrer", shop })} /></InfoRow>
                  {shop.attributes.blocked_at && <InfoRow label="Motivo do bloqueio">{shop.attributes.blocked_reason}</InfoRow>}
                  <InfoRow label="Criado em">{formatDate(shop.attributes.created_at)}</InfoRow>
                </MobileCard>
              ))}
            </MobileList>
          </>
        )}
      </Panel>

      {modal?.type === "edit" && <EditShopDialog shop={modal.shop} {...dialogProps} />}
      {modal?.type === "block" && <BlockShopDialog shop={modal.shop} {...dialogProps} />}
      {modal?.type === "referrer" && <ReferrerDialog shop={modal.shop} shops={shops} {...dialogProps} />}
    </SuperAdminPage>
  );
}

export default function MerchantsPage() {
  return (
    <Suspense fallback={<SuperAdminPage title="Lojas & Grupos"><LoadingState /></SuperAdminPage>}>
      <MerchantsPageContent />
    </Suspense>
  );
}
