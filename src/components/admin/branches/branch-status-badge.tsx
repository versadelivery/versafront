import { cn } from "@/lib/utils";
import { branchStatusInfo, type BranchStatusInput } from "./branch-utils";

export function BranchStatusBadge({ shop, className }: { shop: BranchStatusInput | null | undefined; className?: string }) {
  const info = branchStatusInfo(shop);
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold",
        info.className,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", info.dotClassName)} />
      {info.label}
    </span>
  );
}
