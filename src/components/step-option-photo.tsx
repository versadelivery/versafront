"use client";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { fixImageUrl } from "@/utils/image-url";

// Foto inteira em quadro 1:1. Sem foto ou com erro não ocupa espaço.
export function StepOptionPhoto({ url, className }: { url?: string | null; className?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const src = fixImageUrl(url);
  if (!src || failedUrl === src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailedUrl(src)} className={cn("aspect-square shrink-0 rounded-lg bg-gray-100 object-contain", className)} />;
}
