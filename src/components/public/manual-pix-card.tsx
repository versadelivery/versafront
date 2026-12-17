'use client';

import React, { useState } from 'react';
import { QrCode, Copy, Check, ExternalLink, CheckCircle2, Scale } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatCurrency } from '@/lib/utils';

interface ManualPixCardProps {
  orderId: string;
  paymentMethod: string;
  payments?: { payment_method: string; amount: number }[];
  manualPixKey?: string | null;
  manualPixPaymentMoment?: string | null;
  paidAt?: string | null;
  status: string;
  withdrawal: boolean;
  hasVariableWeightItems?: boolean;
  shopPhone?: string;
  onSendReceipt?: () => void;
}

function copyTextFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => copyViaTextarea(text));
  }
  return Promise.resolve(copyViaTextarea(text));
}

function copyViaTextarea(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function ManualPixCard({
  orderId,
  paymentMethod,
  payments = [],
  manualPixKey,
  manualPixPaymentMoment,
  paidAt,
  status,
  withdrawal,
  hasVariableWeightItems = false,
  shopPhone,
  onSendReceipt,
}: ManualPixCardProps) {
  const [copied, setCopied] = useState(false);

  const splitPixPart = payments.find((p) => p.payment_method === 'manual_pix');
  const usesManualPix = paymentMethod === 'manual_pix' || Boolean(splitPixPart);

  if (!usesManualPix || status === 'cancelled') return null;

  if (paidAt) {
    return (
      <div className="bg-white border border-[#E5E2DD] rounded-md overflow-hidden mb-4" data-testid="manual-pix-card">
        <div className="px-5 py-3.5 border-b border-[#E5E2DD] bg-[#FAF9F7] flex items-center gap-2">
          <QrCode className="w-4 h-4 text-primary" />
          <p className="text-base font-semibold text-foreground">Pagamento PIX</p>
        </div>
        <div className="p-5">
          <div className="flex items-center gap-2 text-green-600">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="text-sm font-semibold">Pagamento confirmado!</span>
          </div>
          <p className="text-xs text-muted-foreground mt-1.5">
            Pago em {new Date(paidAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
          </p>
        </div>
      </div>
    );
  }

  const trimmedKey = (manualPixKey || '').trim();
  const isOnDelivery = manualPixPaymentMoment === 'on_delivery' && !trimmedKey;

  const handleCopy = async () => {
    if (!trimmedKey) return;
    const ok = await copyTextFallback(trimmedKey);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  if (isOnDelivery) {
    return (
      <div className="bg-white border border-[#E5E2DD] rounded-md overflow-hidden mb-4" data-testid="manual-pix-card">
        <div className="px-5 py-3.5 border-b border-[#E5E2DD] bg-[#FAF9F7] flex items-center gap-2">
          <QrCode className="w-4 h-4 text-primary" />
          <p className="text-base font-semibold text-foreground">Pagamento PIX</p>
        </div>
        <div className="p-5">
          <p className="text-sm text-muted-foreground">
            {withdrawal
              ? 'Você realizará o pagamento via PIX no momento da retirada na loja.'
              : 'Você realizará o pagamento via PIX no momento da entrega.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-[#E5E2DD] rounded-md overflow-hidden mb-4" data-testid="manual-pix-card">
      <div className="px-5 py-3.5 border-b border-[#E5E2DD] bg-[#FAF9F7] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <QrCode className="w-4 h-4 text-primary" />
          <p className="text-base font-semibold text-foreground">Pague via PIX</p>
        </div>
        {splitPixPart && (
          <span className="text-sm font-semibold text-primary">
            {formatCurrency(splitPixPart.amount)}
          </span>
        )}
      </div>

      <div className="p-5 space-y-3">
        {trimmedKey ? (
          <>
            {hasVariableWeightItems && (
              ['ready', 'left_for_delivery', 'delivered'].includes(status) ? (
                <div
                  className="bg-emerald-50 border border-emerald-200 rounded-md px-3.5 py-2.5 flex items-start gap-2.5"
                  data-testid="manual-pix-variable-weight-confirmed"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <p className="text-xs text-emerald-900 leading-relaxed">
                    Pesagem concluída — confira o valor atualizado acima antes de realizar o pagamento via PIX.
                  </p>
                </div>
              ) : (
                <div
                  className="bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2.5 flex items-start gap-2.5"
                  data-testid="manual-pix-variable-weight-notice"
                >
                  <Scale className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-900 leading-relaxed">
                    <p className="font-semibold">Pedido com produto de peso variável</p>
                    <p className="mt-0.5">
                      Aguarde a loja confirmar a pesagem real e o valor atualizado antes de realizar o pagamento via PIX.
                    </p>
                  </div>
                </div>
              )
            )}

            <p className="text-sm text-muted-foreground">
              Copie a chave PIX da loja para realizar o pagamento do pedido #{orderId} no app do seu banco:
            </p>

            <div className="bg-[#FAF9F7] border border-[#E5E2DD] rounded-md px-3.5 py-3">
              <p className="text-xs font-medium text-muted-foreground mb-1">Chave PIX</p>
              <p
                className="font-mono text-sm font-semibold text-foreground break-all select-all"
                data-testid="manual-pix-key"
              >
                {trimmedKey}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <Button
                type="button"
                variant={copied ? 'outline' : 'default'}
                className={`flex-1 h-10 rounded-md gap-2 cursor-pointer ${
                  copied ? 'border-green-600 text-green-700 bg-green-50 hover:bg-green-50 hover:text-green-700' : ''
                }`}
                onClick={handleCopy}
                data-testid="copy-manual-pix-btn"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" />
                    Chave PIX copiada!
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copiar chave PIX
                  </>
                )}
              </Button>

              {shopPhone && onSendReceipt && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onSendReceipt}
                  className="flex-1 h-10 rounded-md border-green-600 text-green-700 hover:bg-green-50 hover:text-green-800 gap-2 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4" />
                  Enviar comprovante (WhatsApp)
                </Button>
              )}
            </div>

            {shopPhone && (
              <p className="text-xs text-muted-foreground">
                Após realizar o pagamento, envie o comprovante para a loja pelo WhatsApp.
              </p>
            )}
          </>
        ) : (
          <>
            {hasVariableWeightItems && !['ready', 'left_for_delivery', 'delivered'].includes(status) && (
              <div
                className="bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2.5 flex items-start gap-2.5"
                data-testid="manual-pix-variable-weight-notice"
              >
                <Scale className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-900 leading-relaxed">
                  <p className="font-semibold">Pedido com produto de peso variável</p>
                  <p className="mt-0.5">
                    Aguarde a loja confirmar a pesagem real e o valor atualizado antes de realizar o pagamento via PIX.
                  </p>
                </div>
              </div>
            )}
            <p className="text-sm text-muted-foreground">
              Envie o comprovante de pagamento ao estabelecimento.
            </p>
            {shopPhone && onSendReceipt && (
              <Button
                type="button"
                variant="outline"
                onClick={onSendReceipt}
                className="w-full sm:w-auto h-10 rounded-md border-green-600 text-green-700 hover:bg-green-50 hover:text-green-800 gap-2 cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                Enviar comprovante (WhatsApp)
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
