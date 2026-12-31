import { Button } from "@/components/ui/button";
import { Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Skeleton } from "../ui/skeleton";
import type { StoreLink } from "@/components/admin/branches/branch-utils";

interface UrlCardProps {
  title?: string;
  url?: string;
  links?: StoreLink[];
  isLoading?: boolean;
}

export function UrlCard({ title, url, links, isLoading }: UrlCardProps) {
  const resolvedLinks: StoreLink[] =
    links && links.length > 0
      ? links
      : url
        ? [{ kind: "group", label: title || "", url }]
        : [];

  const handleCopy = (targetUrl: string) => {
    navigator.clipboard.writeText(targetUrl);
    toast.success("URL copiada com sucesso!");
  };

  return (
    <div className="bg-background rounded-lg p-5 sm:p-6 border border-border shadow-xs">
      {isLoading ? (
        <Skeleton className="h-4 w-full flex items-center justify-center my-2" />
      ) : resolvedLinks.length <= 1 ? (
        <div className="flex items-center justify-between gap-4">
          <div className="flex-1 min-w-0">
            {resolvedLinks[0]?.label && (
              <h3 className="font-outfit text-sm font-semibold mb-1">{resolvedLinks[0].label}</h3>
            )}
            <p className="font-outfit text-sm text-muted-foreground break-all">
              {resolvedLinks[0]?.url}
            </p>
          </div>
          {resolvedLinks[0] && (
            <div className="flex items-center gap-1 shrink-0">
              <Button
                variant="ghost"
                size="icon"
                onClick={() => handleCopy(resolvedLinks[0].url)}
                aria-label="Copiar link"
                className="text-muted-foreground hover:text-primary cursor-pointer"
              >
                <Copy className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => window.open(resolvedLinks[0].url, "_blank")}
                aria-label="Abrir link"
                className="text-muted-foreground hover:text-primary cursor-pointer"
              >
                <ExternalLink className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="divide-y divide-border">
          {resolvedLinks.map((item) => (
            <div
              key={`${item.kind}-${item.url}`}
              className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0"
            >
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-gray-800">{item.label}</p>
                <p className="font-outfit text-sm text-muted-foreground break-all">{item.url}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleCopy(item.url)}
                  aria-label={`Copiar ${item.label}`}
                  className="text-muted-foreground hover:text-primary cursor-pointer"
                >
                  <Copy className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => window.open(item.url, "_blank")}
                  aria-label={`Abrir ${item.label}`}
                  className="text-muted-foreground hover:text-primary cursor-pointer"
                >
                  <ExternalLink className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
