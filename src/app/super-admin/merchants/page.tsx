"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Store, Loader2, CheckCircle, Clock, XCircle, LogIn, UserPlus, Ban, Pencil, LockOpen } from "lucide-react";
import { API_BASE_URL } from "@/api/routes";
import {
  getSuperAdminToken,
  getSuperAdminImpersonationToken,
  setSuperAdminImpersonationToken,
  setToken,
} from "@/lib/auth";
import { toast } from "sonner";
import { impersonateShop } from "@/services/auth-service";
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

function ShopStatus({ shop }: { shop: Shop }) {
  return (
    <>
      {shop.attributes.blocked_at ? (
        <StatusTag tone="red">Bloqueada</StatusTag>
      ) : (
        <StatusTag tone={shop.attributes.approved ? "green" : "amber"}>
          {shop.attributes.approved ? "Aprovado" : "Pendente"}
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

export default function MerchantsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [shops, setShops] = useState<Shop[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingShopId, setLoadingShopId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<{ type: "edit" | "block" | "referrer"; shop: Shop } | null>(null);

  const fetchShops = async () => {
    try {
      const token = getSuperAdminToken();
      const response = await fetch(`${API_BASE_URL}/super_admins/shops`, {
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error("Erro ao carregar as lojas");
      }

      const data = await response.json();
      setShops(data.data || []);
      setError(null);
    } catch (err) {
      setError(errorText(err, "Erro ao carregar as lojas"));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchShops();
  }, []);

  const retry = () => {
    setError(null);
    setIsLoading(true);
    fetchShops();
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
      await fetchShops();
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
      await fetchShops();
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
      // Outra loja, mesma aba: nada do que ficou em cache da anterior pode aparecer
      queryClient.clear();
      setToken(response.token);
      localStorage.setItem('auth_user', JSON.stringify(response.user));
      toast.success("Sessão aberta como a loja selecionada");
      router.push('/admin');
    } catch (err) {
      toast.error(errorText(err, "Erro ao entrar na loja"));
    } finally {
      setLoadingShopId(null);
    }
  };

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
  const approvedCount = shops.filter(s => s.attributes.approved).length;
  const blockedCount = shops.filter(s => s.attributes.blocked_at).length;
  const dialogProps = { onClose: () => setModal(null), onSaved: fetchShops };

  return (
    <SuperAdminPage title="Lojas">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total de lojas" value={ready ? shops.length : EMPTY_VALUE} icon={Store} />
        <StatCard label="Aprovadas" value={ready ? approvedCount : EMPTY_VALUE} icon={CheckCircle} iconClass="text-green-600" valueClass="text-green-600" />
        <StatCard label="Pendentes" value={ready ? pendingCount : EMPTY_VALUE} icon={Clock} iconClass="text-amber-600" valueClass="text-amber-600" />
        <StatCard label="Bloqueadas" value={ready ? blockedCount : EMPTY_VALUE} icon={Ban} iconClass="text-red-600" valueClass="text-red-600" />
      </div>

      <Panel title="Lojas" icon={Store}>
        {isLoading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState message={error} onRetry={retry} />
        ) : shops.length === 0 ? (
          <EmptyState icon={Store}>Nenhuma loja cadastrada</EmptyState>
        ) : (
          <>
            <div className="hidden xl:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#FAF9F7]">
                    <TableHead className={headClass}>Nome</TableHead>
                    <TableHead className={headClass}>Proprietário</TableHead>
                    <TableHead className={headClass}>Telefone</TableHead>
                    <TableHead className={headClass}>Indicada por</TableHead>
                    <TableHead className={headClass}>Status</TableHead>
                    <TableHead className={headClass}>Criado em</TableHead>
                    <TableHead className={`${headClass} text-right`}>Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shops.map((shop) => (
                    <TableRow key={shop.id} className={rowClass}>
                      <TableCell className="py-3 text-sm font-medium">
                        <div className="max-w-[180px] whitespace-normal break-words">{shop.attributes.name}</div>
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
                  ))}
                </TableBody>
              </Table>
            </div>

            <MobileList>
              {shops.map((shop) => (
                <MobileCard
                  key={shop.id}
                  title={shop.attributes.name}
                  tags={<ShopStatus shop={shop} />}
                  actions={renderActions(shop)}
                >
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
