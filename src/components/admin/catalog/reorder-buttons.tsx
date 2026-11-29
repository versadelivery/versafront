import { ChevronDown, ChevronUp } from "lucide-react";

interface ReorderButtonsProps {
  onMove: (dir: -1 | 1) => void;
  isFirst: boolean;
  isLast: boolean;
}

// Setas para subir/descer um item de lista (funcionam no toque, sem arrastar)
export function ReorderButtons({ onMove, isFirst, isLast }: ReorderButtonsProps) {
  const cls = "h-4 w-6 flex items-center justify-center text-muted-foreground disabled:opacity-25 hover:text-foreground";
  return (
    <div className="flex flex-col shrink-0">
      <button type="button" aria-label="Mover para cima" disabled={isFirst} onClick={() => onMove(-1)} className={cls}><ChevronUp className="h-4 w-4" /></button>
      <button type="button" aria-label="Mover para baixo" disabled={isLast} onClick={() => onMove(1)} className={cls}><ChevronDown className="h-4 w-4" /></button>
    </div>
  );
}

export function moveItem<T>(list: T[], index: number, dir: -1 | 1): T[] {
  const target = index + dir;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
