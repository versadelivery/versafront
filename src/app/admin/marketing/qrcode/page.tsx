"use client";

import { useRef, useState } from "react";
import { QRCodeCanvas, QRCodeSVG } from "qrcode.react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Download, QrCode, Copy, Check, ArrowLeft } from "lucide-react";
import { useShop } from "@/hooks/use-shop";
import { useActiveShop } from "@/contexts/active-shop-context";
import { buildStoreLinks } from "@/components/admin/branches/branch-utils";
import { toast } from "sonner";

export default function QRCodePage() {
  const { shop, isLoading } = useShop();
  const { group, publishedShopsCount } = useActiveShop();
  const canvasRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const [selectedKind, setSelectedKind] = useState<"group" | "shop">("group");

  const shopDomain = process.env.NEXT_PUBLIC_SHOP_DOMAIN || (typeof window !== "undefined" ? window.location.origin : "");
  const links = buildStoreLinks({
    origin: shopDomain,
    groupSlug: shop?.group_slug ?? group?.slug,
    shopSlug: shop?.slug,
    publishedShopsCount: shop?.published_shops_count ?? publishedShopsCount,
  });

  const activeLink =
    links.find((l) => l.kind === selectedKind) ??
    links[0] ??
    { kind: "shop" as const, label: "Link da loja", url: shop?.slug ? `${shopDomain}/${shop.slug}` : "" };
  const catalogUrl = activeLink.url;
  const downloadSlug = activeLink.kind === "group"
    ? (shop?.group_slug || group?.slug || shop?.slug || "catalogo")
    : `${shop?.group_slug || group?.slug || ""}-${shop?.slug || "unidade"}`.replace(/^-/, "");

  const handleDownloadPng = () => {
    const tempCanvas = document.createElement("canvas");
    const size = 1024;
    tempCanvas.width = size;
    tempCanvas.height = size;

    const sourceCanvas = canvasRef.current?.querySelector("canvas");
    if (!sourceCanvas) return;

    const ctx = tempCanvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(sourceCanvas, 0, 0, size, size);

    const link = document.createElement("a");
    link.download = `qrcode-${downloadSlug}.png`;
    link.href = tempCanvas.toDataURL("image/png");
    link.click();
  };

  const handleDownloadSvg = () => {
    const svgElement = svgRef.current?.querySelector("svg");
    if (!svgElement) return;

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(svgElement);
    const blob = new Blob([svgString], { type: "image/svg+xml" });
    const link = document.createElement("a");
    link.download = `qrcode-${downloadSlug}.svg`;
    link.href = URL.createObjectURL(blob);
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(catalogUrl);
      setCopied(true);
      toast.success("Link copiado!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Erro ao copiar link");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#FAF9F7]">
        <div className="bg-white border-b border-[#E5E2DD]">
          <div className="max-w-[1920px] mx-auto px-4 sm:px-6">
            <div className="flex items-center justify-between h-16">
              <div className="flex items-center gap-4">
                <a href="/admin/marketing" className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900 transition-colors">
                  <ArrowLeft className="w-5 h-5" />
                  <span className="text-sm font-medium hidden sm:block">Voltar</span>
                </a>
                <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
                <h1 className="font-tomato text-base sm:text-lg font-bold text-gray-900">QR Code do Catálogo</h1>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7]">
      <div className="bg-white border-b border-[#E5E2DD]">
        <div className="max-w-[1920px] mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <a href="/admin/marketing" className="flex items-center gap-1.5 text-muted-foreground hover:text-gray-900 transition-colors">
                <ArrowLeft className="w-5 h-5" />
                <span className="text-sm font-medium hidden sm:block">Voltar</span>
              </a>
              <div className="h-6 w-px bg-[#E5E2DD] hidden sm:block" />
              <h1 className="font-tomato text-base sm:text-lg font-bold text-gray-900">QR Code do Catálogo</h1>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-[1920px] mx-auto px-4 sm:px-6 py-6">
        <Card className="p-6 md:p-8 shadow-none border rounded-xs bg-white">
          <div className="flex flex-col items-center gap-6">
            {links.length > 1 && (
              <div className="inline-flex rounded-md border border-[#E5E2DD] bg-[#FAF9F7] p-1 gap-1">
                {links.map((item) => {
                  const active = activeLink.kind === item.kind;
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      onClick={() => setSelectedKind(item.kind)}
                      className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded transition-colors cursor-pointer ${
                        active
                          ? "bg-white text-gray-900 shadow-xs border border-[#E5E2DD]"
                          : "text-muted-foreground hover:text-gray-900"
                      }`}
                    >
                      {item.kind === "group" ? "Link do grupo" : "Link desta unidade"}
                    </button>
                  );
                })}
              </div>
            )}

            {/* QR Code Preview */}
            <div
              ref={canvasRef}
              className="bg-white p-6 rounded-lg border-2 border-dashed border-gray-200"
            >
              <QRCodeCanvas
                value={catalogUrl}
                size={256}
                level="H"
                marginSize={2}
                bgColor="#FFFFFF"
                fgColor="#000000"
              />
            </div>

            {/* Shop name */}
            <div className="text-center">
              <p className="text-lg font-semibold text-foreground">
                {activeLink.kind === "group" ? (shop?.group_name || group?.name || shop?.name) : shop?.name}
              </p>
              {links.length > 1 && (
                <p className="text-xs text-muted-foreground mt-0.5">{activeLink.label}</p>
              )}
            </div>

            {/* URL display */}
            <div className="w-full max-w-md flex gap-2">
              <Input
                value={catalogUrl}
                readOnly
                className="h-11 text-sm text-muted-foreground bg-muted/50"
              />
              <Button
                variant="outline"
                size="icon"
                className="h-11 w-11 shrink-0 cursor-pointer"
                onClick={handleCopyUrl}
              >
                {copied ? (
                  <Check className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </Button>
            </div>

            {/* Download buttons */}
            <div className="flex flex-col sm:flex-row gap-3 w-full max-w-md">
              <Button
                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white h-11 gap-2 cursor-pointer"
                onClick={handleDownloadPng}
              >
                <Download className="h-4 w-4" />
                Baixar PNG (1024x1024)
              </Button>
              <Button
                variant="outline"
                className="flex-1 h-11 gap-2 cursor-pointer"
                onClick={handleDownloadSvg}
              >
                <Download className="h-4 w-4" />
                Baixar SVG (vetorial)
              </Button>
            </div>

            {/* Hidden SVG for export */}
            <div ref={svgRef} className="hidden">
              <QRCodeSVG
                value={catalogUrl}
                size={1024}
                level="H"
                marginSize={2}
                bgColor="#FFFFFF"
                fgColor="#000000"
              />
            </div>

            {/* Tip */}
            <div className="w-full max-w-md bg-blue-50 border border-blue-200 rounded-lg p-4">
              <div className="flex items-start gap-3">
                <QrCode className="h-5 w-5 text-blue-600 mt-0.5 shrink-0" />
                <div className="text-sm text-blue-800">
                  <p className="font-medium mb-1">Dica de uso</p>
                  <p>
                    {links.length > 1
                      ? "Use o QR Code do grupo em divulgações gerais para o cliente escolher a unidade mais perto, ou o QR Code desta unidade em materiais locais e mesas."
                      : "Imprima o QR Code em cartões de visita, embalagens, panfletos ou adesivos. Seus clientes podem escanear com a câmera do celular para acessar seu catálogo online."}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}
