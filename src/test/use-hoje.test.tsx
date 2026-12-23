/*
 * use-hoje.test.tsx — a tela aberta antes da meia-noite de Brasília passa para o dia novo sem recarregar (#77).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, screen } from "@testing-library/react";
import { Route, Routes } from "react-router-dom";
import { useHoje } from "@/lib/useHoje";
import type { OportunidadeDetalhe as Detalhe } from "@/lib/tipos";
import { condominio, montar, perfilFornecedor } from "./apoio";

const api = vi.hoisted(() => ({ oportunidadeDetalhe: vi.fn(), meusCondominios: vi.fn(), listarCategorias: vi.fn() }));
vi.mock("@/features/matching/api", async (original) => ({ ...(await original<object>()), oportunidadeDetalhe: api.oportunidadeDetalhe }));
vi.mock("@/features/organizacoes/api", async (original) => ({ ...(await original<object>()), meusCondominios: api.meusCondominios }));
vi.mock("@/features/necessidades/api", async (original) => ({ ...(await original<object>()), listarCategorias: api.listarCategorias }));

import OportunidadeDetalhe from "@/features/matching/OportunidadeDetalhe";
import NovaLista from "@/features/necessidades/NovaLista";

/* 23h59min30 e 0h00min30 em Brasília (UTC-3) */
const ANTES = new Date("2026-12-24T02:59:30Z");
const DEPOIS = new Date("2026-12-24T03:00:30Z");
const voltarParaAba = () => act(() => { document.dispatchEvent(new Event("visibilitychange")); });

afterEach(() => { vi.useRealTimers(); });

describe("useHoje", () => {
  beforeEach(() => { vi.useFakeTimers({ now: ANTES }); });

  it("muda de dia sozinho, sem clique, no minuto seguinte à meia-noite", () => {
    const { result } = renderHook(() => useHoje());
    expect(result.current).toBe("2026-12-23");
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(result.current).toBe("2026-12-24");
  });

  it("confere na volta à aba, sem esperar o minuto", () => {
    const { result } = renderHook(() => useHoje());
    vi.setSystemTime(DEPOIS);
    voltarParaAba();
    expect(result.current).toBe("2026-12-24");
  });

  it("para de conferir quando a tela fecha", () => {
    const { unmount } = renderHook(() => useHoje());
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("telas abertas durante a virada do dia", () => {
  beforeEach(() => { vi.useFakeTimers({ now: ANTES, toFake: ["Date"] }); });

  it("a oportunidade com prazo até ontem deixa de aceitar proposta", async () => {
    api.oportunidadeDetalhe.mockResolvedValue({
      id: "l1", titulo: "Manutenção elétrica", descricao: null, status: "aberta", escopo: "condominio", prazo_propostas: "2026-12-23",
      data_desejada: null, publicada_em: "2026-12-01", bairro: "Cambuí", cidade: "Campinas", uf: "SP", unidades: 40, score: 82,
      motivos: [], distancia_km: 3.5, fotos: [], minha_proposta: null,
      itens: [{ id: "i1", descricao: "Lâmpada LED", quantidade: 10, unidade_medida: "un", recorrencia: "unica", categoria: "Elétrica", certificacoes: [], atende: true }],
    } as Detalhe);
    montar(<Routes><Route path="/oportunidades/:id" element={<OportunidadeDetalhe />} /></Routes>, { rota: "/oportunidades/l1", perfil: perfilFornecedor });
    expect(await screen.findByRole("button", { name: "Enviar proposta" })).toBeInTheDocument();
    expect(screen.getByLabelText("Proposta válida até")).toHaveAttribute("min", "2026-12-23");
    vi.setSystemTime(DEPOIS);
    voltarParaAba();
    expect(screen.getByText("Esta lista não recebe mais alterações de proposta.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Enviar proposta" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Proposta válida até")).toHaveAttribute("min", "2026-12-24");
  });

  it("a lista nova passa a exigir prazo a partir do dia novo", async () => {
    api.meusCondominios.mockResolvedValue([condominio]);
    api.listarCategorias.mockResolvedValue([]);
    montar(<NovaLista />);
    const prazo = await screen.findByLabelText("Prazo para propostas");
    expect(prazo).toHaveAttribute("min", "2026-12-23");
    vi.setSystemTime(DEPOIS);
    voltarParaAba();
    expect(prazo).toHaveAttribute("min", "2026-12-24");
  });
});

/* Fim de use-hoje.test.tsx */
