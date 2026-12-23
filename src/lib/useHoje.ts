/*
 * useHoje.ts — o dia de hoje em Brasília, que muda sozinho quando a tela fica aberta depois da meia-noite.
 */
import { useEffect, useState } from "react";
import { dataISO } from "./formatos";

/* Confere a cada minuto e na volta à aba, porque o navegador atrasa o relógio das abas em segundo plano. */
export function useHoje(): string {
  const [hoje, setHoje] = useState(() => dataISO(0));
  useEffect(() => {
    const conferir = () => setHoje(dataISO(0));
    const relogio = setInterval(conferir, 60_000);
    document.addEventListener("visibilitychange", conferir);
    return () => {
      clearInterval(relogio);
      document.removeEventListener("visibilitychange", conferir);
    };
  }, []);
  return hoje;
}

/* Fim de useHoje.ts */
