import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Só o desenho do checkbox. O controle é o botão em volta (role="checkbox"): o Checkbox de verdade
// também é um botão, e botão dentro de botão é HTML inválido.
export function CheckMark({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-4 shrink-0 items-center justify-center rounded-[4px] border shadow-xs",
        checked ? "border-primary bg-primary text-primary-foreground" : "border-input",
      )}
    >
      {checked && <CheckIcon className="size-3.5" />}
    </span>
  );
}
