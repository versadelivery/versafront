import { useCallback, useEffect, useState } from "react";
import { pageAfterPick } from "@/lib/option-wizard";

// Celular: uma etapa por tela. No computador tudo fica numa tela só
export function useIsPhone() {
  const [isPhone, setIsPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setIsPhone(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return isPhone;
}

// `resetKey` muda (ou vira null ao fechar) => volta para a primeira página
export function useOptionWizard(pages: string[], resetKey: unknown, idPrefix: string, force = false) {
  const isPhone = useIsPhone();
  const [page, setPage] = useState(0);
  const wizard = (isPhone || force) && pages.length > 1;
  const current = Math.min(page, Math.max(pages.length - 1, 0));

  useEffect(() => setPage(0), [resetKey]);

  // Depois de escolher numa etapa: celular troca de página; computador rola até a próxima seção
  const advanceFrom = useCallback(
    (key: string) => {
      const next = pageAfterPick(pages, key);
      if (next === null) return;
      window.setTimeout(() => {
        if (wizard) setPage(next);
        else document.getElementById(idPrefix + pages[next])?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 220); // tempo de ver a opção marcada antes de seguir
    },
    [pages, wizard, idPrefix],
  );

  return {
    wizard,
    current,
    pageKey: pages[current],
    isLast: current >= pages.length - 1,
    next: () => setPage(Math.min(current + 1, pages.length - 1)),
    back: () => setPage(Math.max(current - 1, 0)),
    goTo: (key: string) => { const i = pages.indexOf(key); if (i >= 0) setPage(i); },
    advanceFrom,
  };
}
