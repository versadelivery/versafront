'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Copy, Download, Eye, Laptop, MessageCircle, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { SaveActions, useSaveBar } from '@/components/admin/save-bar';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import {
  BLOCK_DEFINITIONS,
  CONNECTOR_LINUX_URL,
  CONNECTOR_WINDOWS_URL,
  DEFAULT_PRINTER_CONFIG,
  cloneViaDefaults,
  resolvePrinterConfig,
  updatePrinterConfig,
  type BlockDefinition,
  type BlockFontSize,
  type BlockKey,
  type BlockStyleConfig,
  type LayoutTab,
  type PaperWidthMm,
  type PrinterConfig,
  type PrintTrigger,
} from '@/services/printer-config';
import { usePrinterConfig } from '@/hooks/use-printer-config';
import { LARGE_FONT_BLOCKS } from '@/lib/printer-layout-schema';
import {
  buildConfigurableWhatsAppMessage,
  buildSamplePreviewOrder,
  columnsFor,
  renderReceiptHtml,
  type PreviewScenarioKey,
} from '@/lib/receipt-layout';
import api from '@/api/config';

const statusLabels: Record<string, string> = {
  received: 'Recebido',
  accepted: 'Aceito',
  in_analysis: 'Em análise',
  in_preparation: 'Em preparo',
  ready: 'Pronto',
  left_for_delivery: 'Saiu para entrega',
  delivered: 'Entregue',
};

const GROUP_LABELS: Record<BlockDefinition['group'], string> = {
  header: 'Cabeçalho',
  items: 'Itens do pedido',
  footer: 'Totais, pagamento e rodapé',
};

const GROUPS: readonly BlockDefinition['group'][] = ['header', 'items', 'footer'];

type PreviewScenario = PreviewScenarioKey;

function renderWhatsAppFormattedLine(line: string) {
  const parts = line.split(/(\*[^*]+\*)/g);
  return parts.map((part, idx) =>
    part.startsWith('*') && part.endsWith('*') && part.length > 2 ? (
      <strong key={idx} className="font-semibold text-gray-900">
        {part.slice(1, -1)}
      </strong>
    ) : (
      <span key={idx}>{part}</span>
    ),
  );
}

export default function PrinterSettingsPage() {
  const { config, setConfig, loading, error, reload } = usePrinterConfig();
  const ready = !loading && !error;
  const [draft, setDraft] = useState<PrinterConfig>(DEFAULT_PRINTER_CONFIG);
  const [saving, setSaving] = useState(false);
  const [activeVia, setActiveVia] = useState<LayoutTab>('complete');
  const [previewVia, setPreviewVia] = useState<LayoutTab>('complete');
  const [previewWidth, setPreviewWidth] = useState<PaperWidthMm>(80);
  const [previewScenario, setPreviewScenario] = useState<PreviewScenario>('delivery');

  const { data: flow } = useQuery({
    queryKey: ['order-flow-config-for-printing'],
    queryFn: async () => (await api.get('/shop_order_flow_configs')).data.data.attributes as { statuses: string[] },
  });
  const availableStatuses = flow?.statuses?.length
    ? flow.statuses
    : ['received', 'accepted', 'in_preparation', 'ready', 'left_for_delivery', 'delivered'];

  useEffect(() => {
    setDraft(resolvePrinterConfig(config));
  }, [config]);

  const setField = <K extends keyof PrinterConfig>(key: K, value: PrinterConfig[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const patchBlock = (via: LayoutTab, blockKey: BlockKey, patch: Partial<BlockStyleConfig>) => {
    setDraft((current) => {
      const nextVia = {
        ...current.layout_config[via],
        [blockKey]: { ...current.layout_config[via][blockKey], ...patch },
      };
      const nextLayout = { ...current.layout_config, [via]: nextVia };
      return {
        ...current,
        layout_config: nextLayout,
        complete_show_cnpj: nextLayout.complete.shop_cnpj.enabled,
        complete_show_address: nextLayout.complete.customer_address.enabled,
        complete_show_phone: nextLayout.complete.customer_phone.enabled,
      };
    });
  };

  const resetViaDefaults = (via: LayoutTab) => {
    setDraft((current) => {
      const nextLayout = { ...current.layout_config, [via]: cloneViaDefaults(via) };
      return {
        ...current,
        layout_config: nextLayout,
        complete_show_cnpj: nextLayout.complete.shop_cnpj.enabled,
        complete_show_address: nextLayout.complete.customer_address.enabled,
        complete_show_phone: nextLayout.complete.customer_phone.enabled,
      };
    });
    const viaName = via === 'complete' ? 'via do cliente' : via === 'summary' ? 'via de produção' : 'mensagem WhatsApp / Copiar';
    toast.success(`Padrões da ${viaName} restaurados (clique em Salvar para confirmar)`);
  };

  const selectViaTab = (via: LayoutTab) => {
    setActiveVia(via);
    setPreviewVia(via);
  };

  const previewHtml = useMemo(() => {
    if (previewVia === 'whatsapp') return '';
    const sample = buildSamplePreviewOrder(previewScenario);
    return renderReceiptHtml(sample, previewVia, {
      paperWidthMm: previewWidth,
      layoutConfig: draft.layout_config,
    });
  }, [draft.layout_config, previewScenario, previewVia, previewWidth]);

  const previewWhatsAppText = useMemo(() => {
    if (previewVia !== 'whatsapp') return '';
    const sample = buildSamplePreviewOrder(previewScenario);
    return buildConfigurableWhatsAppMessage(sample, {
      layoutConfig: draft.layout_config,
    });
  }, [draft.layout_config, previewScenario, previewVia]);

  const save = async () => {
    try {
      setSaving(true);
      const saved = await updatePrinterConfig(draft);
      setConfig(saved);
      setDraft(saved);
      toast.success('Configurações de impressão salvas');
    } catch {
      toast.error('Não foi possível salvar as configurações');
    } finally {
      setSaving(false);
    }
  };

  const normalizedCurrent = useMemo(() => resolvePrinterConfig(config), [config]);
  const normalizedDraft = useMemo(() => resolvePrinterConfig(draft), [draft]);

  useSaveBar({
    dirty: ready && JSON.stringify(normalizedDraft) !== JSON.stringify(normalizedCurrent),
    saving,
    onSave: save,
    onCancel: () => setDraft(normalizedCurrent),
  });

  const isWhatsAppTab = activeVia === 'whatsapp';
  const viaEnabledKey = (activeVia === 'summary' ? 'summary_enabled' : 'complete_enabled') as 'complete_enabled' | 'summary_enabled';
  const viaAutomationKey = (activeVia === 'summary' ? 'summary_automation' : 'complete_automation') as 'complete_automation' | 'summary_automation';
  const viaTriggerKey = (activeVia === 'summary' ? 'summary_trigger' : 'complete_trigger') as 'complete_trigger' | 'summary_trigger';
  const viaEnabled = isWhatsAppTab ? true : Boolean(draft[viaEnabledKey]);
  const viaBlocks = draft.layout_config[activeVia];
  const connectionBadge = (connected: boolean, label: string) => (
    <span className={cn(
      'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
      connected ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600',
    )}>
      {label}
    </span>
  );

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      <div className="border-b border-[#E5E2DD] bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <Link href="/admin/settings" className="flex items-center gap-1.5 text-muted-foreground transition-colors hover:text-gray-900">
              <ArrowLeft className="h-5 w-5" />
              <span className="hidden text-sm font-medium sm:block">Voltar</span>
            </Link>
            <div className="hidden h-6 w-px bg-[#E5E2DD] sm:block" />
            <h1 className="truncate font-tomato text-lg font-bold text-gray-900">Impressoras</h1>
          </div>
          <SaveActions />
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-4 px-4 py-6 sm:px-6">
        {loading && <p role="status" className="text-sm font-medium text-muted-foreground">Carregando configurações…</p>}
        {error && !loading && (
          <div role="alert" className="flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between">
            <p>Não foi possível carregar as configurações de impressão. Nada foi alterado.</p>
            <Button type="button" variant="outline" size="sm" onClick={() => void reload()}>Tentar de novo</Button>
          </div>
        )}
        {ready && config.print_target === 'mobile_bluetooth' && connectionBadge(
          config.mobile_bluetooth_connected,
          `Bluetooth do app: ${config.mobile_bluetooth_connected ? 'Conectado' : 'Não conectado'}`,
        )}
        <p className="text-sm text-muted-foreground">
          {draft.print_target === 'mobile_bluetooth'
            ? 'O app Versa está selecionado como destino da impressão. A impressora Bluetooth e a fila automática são configuradas no app Android.'
            : 'A impressão automática envia o pedido ao Conector Versa quando ele entrar no status escolhido. As duas vias são independentes e impressas separadamente.'}
        </p>

        <section className="overflow-hidden rounded-md border border-[#E5E2DD] bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E2DD] px-4 py-3.5 sm:px-5">
            <div className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-primary" />
              <h2 className="font-tomato text-base font-semibold text-gray-900">Conector Versa</h2>
            </div>
            {!ready || config.print_target !== 'desktop' ? null : draft.desktop_update_required ? (
              <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                Atualização necessária{draft.desktop_version ? ` · v${draft.desktop_version}` : ''}
              </span>
            ) : draft.desktop_connected ? (
              <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                Conectado{draft.desktop_version ? ` · v${draft.desktop_version}` : ''}
              </span>
            ) : connectionBadge(false, `Não conectado${draft.desktop_version ? ` · última versão: v${draft.desktop_version}` : ''}`)}
          </div>
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-sm text-muted-foreground">
              Baixe no computador conectado à impressora térmica (58 mm ou 80 mm).
            </p>
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
              <Button asChild variant="outline" size="sm" className="w-full sm:w-auto">
                <a href={CONNECTOR_WINDOWS_URL}>
                  <Download className="mr-2 h-4 w-4" />
                  Windows (.exe)
                </a>
              </Button>
              <Button asChild variant="outline" size="sm" className="w-full sm:w-auto">
                <a href={CONNECTOR_LINUX_URL} download>
                  <Download className="mr-2 h-4 w-4" />
                  Linux
                </a>
              </Button>
            </div>
          </div>
        </section>

        {/* Travado até carregar: a configuração que chega depois apagaria a escolha */}
        <fieldset disabled={!ready} className={cn('grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_390px]', !ready && 'opacity-60')}>
          <div className="space-y-4 min-w-0">
            <div className="grid grid-cols-3 gap-1 rounded-md border border-[#E5E2DD] bg-white p-1" role="tablist" aria-label="Via da comanda">
              {([
                ['complete', 'Via do cliente', draft.complete_enabled],
                ['summary', 'Via de produção', draft.summary_enabled],
                ['whatsapp', 'WhatsApp / Copiar', null],
              ] as readonly (readonly [LayoutTab, string, boolean | null])[]).map(([via, label, isOn]) => (
                <button
                  key={via}
                  type="button"
                  role="tab"
                  aria-selected={activeVia === via}
                  onClick={() => selectViaTab(via)}
                  className={cn(
                    'flex cursor-pointer flex-wrap items-center justify-center gap-1.5 rounded px-2.5 py-2.5 text-xs font-semibold transition-colors sm:text-sm',
                    activeVia === via ? 'bg-primary text-white shadow-sm' : 'text-gray-700 hover:bg-[#FAF9F7]',
                  )}
                >
                  <span>{label}</span>
                  {isOn !== null && (
                    <span className={cn(
                      'rounded-full px-2 py-0.5 text-[11px] font-medium',
                      activeVia === via
                        ? 'bg-white/20 text-white'
                        : isOn ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500',
                    )}>
                      {isOn ? 'Ativa' : 'Inativa'}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {isWhatsAppTab ? (
              <section className="overflow-hidden rounded-md border border-[#E5E2DD] bg-white">
                <div className="flex items-start gap-3 px-4 py-4 sm:px-5">
                  <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <h2 className="font-tomato text-base font-semibold text-gray-900">
                      Mensagem do WhatsApp e Copiar pedido
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Define quais informações saem ao clicar em <strong>Enviar no WhatsApp</strong> ou <strong>Copiar pedido</strong> (WhatsApp / Telegram), tanto no painel web quanto no app.
                    </p>
                  </div>
                </div>
              </section>
            ) : (
              <section className="overflow-hidden rounded-md border border-[#E5E2DD] bg-white">
                <div className="flex items-center justify-between gap-4 border-b border-[#E5E2DD] px-4 py-4 sm:px-5">
                  <div className="min-w-0">
                    <h2 className="font-tomato text-base font-semibold text-gray-900">
                      {activeVia === 'complete' ? 'Via do cliente (completa)' : 'Via de produção (cozinha / balcão)'}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {activeVia === 'complete'
                        ? 'Dados da loja e do cliente, itens, preços, entrega, totais e pagamento.'
                        : 'Separação, preparo e montagem — compacta e sem dados desnecessários para a cozinha.'}
                    </p>
                  </div>
                  <Switch
                    checked={viaEnabled}
                    onCheckedChange={(value) => setField(viaEnabledKey, value)}
                    aria-label={activeVia === 'complete' ? 'Ativar via do cliente' : 'Ativar via de produção'}
                    className="shrink-0"
                  />
                </div>

                <fieldset disabled={!viaEnabled} className={cn('grid gap-4 px-4 py-4 sm:grid-cols-2 sm:px-5', !viaEnabled && 'opacity-50')}>
                  <div>
                    <p className="mb-2 text-sm font-medium text-gray-800">Automação</p>
                    <div className="grid grid-cols-2 gap-1 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] p-1" role="radiogroup" aria-label="Automação">
                      {([['manual', 'Manual'], ['automatic', 'Automático']] as const).map(([value, text]) => (
                        <button
                          key={value}
                          type="button"
                          role="radio"
                          aria-checked={draft[viaAutomationKey] === value}
                          onClick={() => setField(viaAutomationKey, value)}
                          className={cn(
                            'cursor-pointer rounded px-2 py-2 text-sm font-medium transition-colors',
                            draft[viaAutomationKey] === value ? 'bg-primary text-white shadow-sm' : 'text-gray-600 hover:bg-white',
                          )}
                        >
                          {text}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-800" htmlFor={`${activeVia}-trigger`}>
                      Imprimir quando
                    </label>
                    <Select
                      value={String(draft[viaTriggerKey] || 'received')}
                      onValueChange={(value) => setField(viaTriggerKey, value as PrintTrigger)}
                      disabled={!viaEnabled}
                    >
                      <SelectTrigger id={`${activeVia}-trigger`} className="h-10 w-full border-input bg-secondary">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {availableStatuses.map((status) => (
                          <SelectItem key={status} value={status}>{statusLabels[status] || status}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </fieldset>
              </section>
            )}

            <section className={cn('overflow-hidden rounded-md border border-[#E5E2DD] bg-white', !viaEnabled && 'opacity-55')}>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E2DD] px-4 py-4 sm:px-5">
                <div>
                  <h2 className="font-tomato text-base font-semibold text-gray-900">
                    {isWhatsAppTab ? 'Blocos da mensagem' : 'Blocos e estilos'}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {isWhatsAppTab
                      ? 'A ordem dos blocos é fixa. Escolha quais informações entram na mensagem e quais ficam em negrito (*texto*).'
                      : 'A ordem dos blocos é fixa. Ajuste conteúdo, estilo e fonte (Pequeno ou Médio; nos itens, também Grande) apenas para esta via.'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!viaEnabled}
                  onClick={() => resetViaDefaults(activeVia)}
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                  Restaurar padrões
                </Button>
              </div>

              <fieldset disabled={!viaEnabled} className="divide-y divide-[#E5E2DD]">
                {GROUPS.map((group) => (
                  <div key={group} className="space-y-2.5 px-4 py-4 sm:px-5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {GROUP_LABELS[group]}
                    </h3>
                    <div className="space-y-2.5">
                      {BLOCK_DEFINITIONS.filter((def) => def.group === group).map((def) => {
                        const block = viaBlocks[def.key];
                        return (
                          <div
                            key={def.key}
                            data-testid={`block-card-${activeVia}-${def.key}`}
                            className={cn(
                              'rounded-md border p-3 transition-colors',
                              block.enabled ? 'border-[#E5E2DD] bg-white' : 'border-dashed border-gray-200 bg-[#FAF9F7]/70',
                            )}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-gray-900">{def.label}</p>
                                <p className="mt-0.5 text-xs text-muted-foreground">{def.description}</p>
                              </div>
                              <div className="flex shrink-0 items-center gap-2">
                                <span className="text-xs text-muted-foreground">
                                  {isWhatsAppTab ? 'Incluir na mensagem' : 'Incluir na impressão'}
                                </span>
                                <Switch
                                  checked={block.enabled}
                                  onCheckedChange={(checked) => patchBlock(activeVia, def.key, { enabled: checked })}
                                  aria-label={`Incluir ${def.label} ${isWhatsAppTab ? 'na mensagem' : 'na impressão'}`}
                                />
                              </div>
                            </div>

                            {block.enabled && (
                              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0EDE8] pt-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <label className={cn(
                                    'flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors',
                                    block.bold ? 'border-primary/40 bg-primary/5 text-gray-900' : 'border-[#E5E2DD] text-gray-600',
                                  )}>
                                    <Checkbox
                                      checked={block.bold}
                                      onCheckedChange={(v) => patchBlock(activeVia, def.key, { bold: v === true })}
                                    />
                                    {isWhatsAppTab ? 'Negrito (*texto*)' : 'Negrito'}
                                  </label>

                                  {!isWhatsAppTab && (
                                    <label className={cn(
                                      'flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors',
                                      block.inverted ? 'border-gray-900 bg-gray-900 text-white' : 'border-[#E5E2DD] text-gray-600',
                                    )}>
                                      <Checkbox
                                        checked={block.inverted}
                                        onCheckedChange={(v) => patchBlock(activeVia, def.key, { inverted: v === true })}
                                      />
                                      Fundo preto, texto branco
                                    </label>
                                  )}

                                  {!isWhatsAppTab && def.allowCenter && (
                                    <label className={cn(
                                      'flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors',
                                      block.centered ? 'border-primary/40 bg-primary/5 text-gray-900' : 'border-[#E5E2DD] text-gray-600',
                                    )}>
                                      <Checkbox
                                        checked={block.centered}
                                        onCheckedChange={(v) => patchBlock(activeVia, def.key, { centered: v === true })}
                                      />
                                      Centralizado
                                    </label>
                                  )}
                                </div>

                                {!isWhatsAppTab && (
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs text-muted-foreground">Fonte:</span>
                                    <div className="inline-flex rounded-md border border-[#E5E2DD] bg-[#FAF9F7] p-0.5" role="radiogroup" aria-label={`Tamanho da fonte de ${def.label}`}>
                                      {([['small', 'Pequeno'], ['medium', 'Médio'], ...(LARGE_FONT_BLOCKS.includes(def.key) ? [['large', 'Grande']] : [])] as [BlockFontSize, string][]).map(([sizeVal, sizeText]) => (
                                        <button
                                          key={sizeVal}
                                          type="button"
                                          role="radio"
                                          aria-checked={block.font_size === sizeVal}
                                          onClick={() => patchBlock(activeVia, def.key, { font_size: sizeVal })}
                                          className={cn(
                                            'cursor-pointer rounded px-2 py-1 text-xs font-medium transition-colors',
                                            block.font_size === sizeVal ? 'bg-primary text-white shadow-sm' : 'text-gray-600 hover:bg-white',
                                          )}
                                        >
                                          {sizeText}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </fieldset>
            </section>
          </div>

          <aside className="lg:sticky lg:top-6">
            <section className="overflow-hidden rounded-md border border-[#E5E2DD] bg-white">
              <div className="border-b border-[#E5E2DD] px-4 py-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-primary" />
                    <h2 className="font-tomato text-base font-semibold text-gray-900">
                      {previewVia === 'whatsapp' ? 'Prévia da mensagem' : 'Prévia da comanda'}
                    </h2>
                  </div>
                  {previewVia === 'whatsapp' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        navigator.clipboard.writeText(previewWhatsAppText).then(() => {
                          toast.success('Prévia copiada!');
                        });
                      }}
                    >
                      <Copy className="mr-1 h-3.5 w-3.5" />
                      Copiar
                    </Button>
                  ) : (
                    <div className="inline-flex rounded-md border border-[#E5E2DD] bg-[#FAF9F7] p-0.5 text-xs">
                      {([80, 58] as const).map((w) => (
                        <button
                          key={w}
                          type="button"
                          onClick={() => setPreviewWidth(w)}
                          className={cn(
                            'cursor-pointer rounded px-2 py-1 font-medium transition-colors',
                            previewWidth === w ? 'bg-primary text-white' : 'text-gray-600 hover:bg-white',
                          )}
                        >
                          {w} mm
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1 rounded-md border border-[#E5E2DD] bg-[#FAF9F7] p-1">
                  {([
                    ['complete', 'Cliente'],
                    ['summary', 'Produção'],
                    ['whatsapp', 'WhatsApp'],
                  ] as readonly (readonly [LayoutTab, string])[]).map(([via, label]) => (
                    <button
                      key={via}
                      type="button"
                      onClick={() => setPreviewVia(via)}
                      className={cn(
                        'cursor-pointer rounded px-2 py-1.5 text-xs font-semibold transition-colors',
                        previewVia === via ? 'bg-primary text-white shadow-sm' : 'text-gray-600 hover:bg-white',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['delivery', 'Delivery · PIX'],
                    ['pickup', 'Retirada'],
                    ['cash', 'Dinheiro c/ troco'],
                    ['weight', 'Por peso (2 un.)'],
                  ] as readonly (readonly [PreviewScenario, string])[]).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setPreviewScenario(key)}
                      className={cn(
                        'cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                        previewScenario === key
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-[#E5E2DD] text-gray-600 hover:bg-[#FAF9F7]',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {previewVia === 'whatsapp' ? (
                <div className="bg-[#ECE5DD] p-4">
                  <div className="max-h-[520px] overflow-y-auto rounded-lg rounded-tl-none bg-[#DCF8C6] p-3.5 text-xs leading-relaxed text-gray-800 shadow-sm whitespace-pre-wrap break-words">
                    {previewWhatsAppText.split('\n').map((line, i) => (
                      <div key={i} className={line === '' ? 'h-2.5' : undefined}>
                        {line ? renderWhatsAppFormattedLine(line) : null}
                      </div>
                    ))}
                  </div>
                  <p className="mt-2.5 text-center text-[11px] text-gray-600">
                    Mesma formatação usada em Enviar no WhatsApp e Copiar pedido
                  </p>
                </div>
              ) : (
                <div className="bg-[#EFECE6] p-4">
                  <iframe
                    title={`Prévia ${previewVia === 'complete' ? 'Via do cliente' : 'Via de produção'}`}
                    srcDoc={previewHtml}
                    className={cn(
                      'mx-auto h-[520px] max-w-full rounded-sm border border-gray-300 bg-white shadow-md transition-all',
                      previewWidth === 58 ? 'w-[240px]' : 'w-[340px]',
                    )}
                  />
                  <p className="mt-2.5 text-center text-[11px] text-muted-foreground">
                    {`${previewWidth} mm: Médio ${columnsFor(previewWidth, 'medium')} cols · Pequeno ${columnsFor(previewWidth, 'small')} cols`}
                  </p>
                </div>
              )}
            </section>
          </aside>
        </fieldset>
      </div>
    </div>
  );
}
