/*
 * detalhe-oportunidade.test.tsx — a tela de detalhe da oportunidade com a API simulada (#29):
 * carregamento, erro com "Tentar de novo", oportunidade indisponível, item bloqueado, envio só dos itens
 * atendidos, falha do envio e da retirada, lista fechada e axe com dados. Não depende do Supabase publicado (#2).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { Route, Routes } from "react-router-dom";
import { dataISO } from "@/lib/formatos";
import type { OportunidadeDetalhe as Detalhe } from "@/lib/tipos";
import { montar, perfilFornecedor } from "./apoio";

const api = vi.hoisted(() => ({
  oportunidadeDetalhe: vi.fn(),
  enviarProposta: vi.fn(),
  retirarProposta: vi.fn(),
  toastErro: vi.fn(),
}));

vi.mock("@/features/matching/api", async (original) => ({ ...(await original<object>()), oportunidadeDetalhe: api.oportunidadeDetalhe }));
vi.mock("@/features/propostas/api", async (original) => ({
  ...(await original<object>()), enviarProposta: api.enviarProposta, retirarProposta: api.retirarProposta,
}));
vi.mock("sonner", async (original) => {
  const real = await original<typeof import("sonner")>();
  return { ...real, toast: Object.assign(vi.fn(), real.toast, { error: api.toastErro, success: vi.fn() }) };
});

import OportunidadeDetalhe from "@/features/matching/OportunidadeDetalhe";

/* Dados fictícios: 1 item atendido e 1 bloqueado por certificação. */
const aberta: Detalhe = {
  id: "l1",
  titulo: "Manutenção elétrica",
  descricao: "Troca de lâmpadas do hall",
  status: "aberta",
  escopo: "condominio",
  prazo_propostas: null,
  data_desejada: null,
  publicada_em: "2026-11-01",
  bairro: "Cambuí",
  cidade: "Campinas",
  uf: "SP",
  unidades: 40,
  score: 82,
  motivos: ["Atende a categoria"],
  distancia_km: 3.5,
  fotos: [],
  itens: [
    { id: "i1", descricao: "Lâmpada LED", quantidade: 10, unidade_medida: "un", recorrencia: "unica", categoria: "Elétrica", certificacoes: [], atende: true },
    { id: "i2", descricao: "Quadro de força", quantidade: 1, unidade_medida: "un", recorrencia: "unica", categoria: "Elétrica", certificacoes: ["nr10"], atende: false },
  ],
  minha_proposta: null,
};

const enviada: Detalhe = {
  ...aberta,
  minha_proposta: {
    id: "p1", status: "enviada", valor_total: 120, prazo_execucao_dias: 5, validade: "2026-12-30", condicoes: null,
    itens: [{ item_id: "i1", valor_unitario: 12, observacao: null }],
  },
};

function abrir(id = "l1") {
  return montar(
    <Routes>
      <Route path="/oportunidades/:id" element={<OportunidadeDetalhe />} />
    </Routes>,
    { rota: `/oportunidades/${id}`, perfil: perfilFornecedor },
  );
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
});

describe("detalhe da oportunidade", () => {
  it("mostra o carregamento", () => {
    api.oportunidadeDetalhe.mockReturnValue(new Promise(() => {}));
    abrir();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
  });

  it("mostra o erro e tenta de novo", async () => {
    api.oportunidadeDetalhe.mockRejectedValueOnce(new Error("Falha de rede")).mockResolvedValue(aberta);
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha de rede");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Manutenção elétrica" })).toBeInTheDocument();
    expect(api.oportunidadeDetalhe).toHaveBeenCalledTimes(2);
    expect(api.oportunidadeDetalhe).toHaveBeenLastCalledWith("l1");
  });

  it("avisa quando a oportunidade não está disponível para o cadastro", async () => {
    api.oportunidadeDetalhe.mockRejectedValue(new Error("Oportunidade não disponível para o seu cadastro"));
    abrir("outra");
    expect(await screen.findByRole("alert")).toHaveTextContent("Oportunidade não disponível para o seu cadastro");
    expect(screen.queryByRole("button", { name: "Enviar proposta" })).not.toBeInTheDocument();
  });

  it("bloqueia o item sem a certificação e envia só os itens atendidos", async () => {
    api.oportunidadeDetalhe.mockResolvedValue(aberta);
    api.enviarProposta.mockResolvedValue("p1");
    abrir();
    expect(await screen.findByText("Exige NR-10 (elétrica) aprovado")).toBeInTheDocument();
    expect(screen.getAllByRole("textbox", { name: /Valor por un/ })).toHaveLength(1);
    const enviar = screen.getByRole("button", { name: "Enviar proposta" });
    expect(enviar).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Valor por un (R$)"), { target: { value: "12,50" } });
    expect(screen.getByText("Total (1 de 1 itens)")).toBeInTheDocument();
    fireEvent.click(enviar);
    await waitFor(() => expect(api.enviarProposta).toHaveBeenCalledTimes(1));
    expect(api.enviarProposta.mock.calls[0][0]).toMatchObject({
      lista_id: "l1", prazo_execucao_dias: 7, itens: [{ item_id: "i1", valor_unitario: 12.5 }],
    });
  });

  it("avisa quando o envio falha", async () => {
    api.oportunidadeDetalhe.mockResolvedValue(aberta);
    api.enviarProposta.mockRejectedValue(new Error("Esta lista não está recebendo propostas"));
    abrir();
    fireEvent.change(await screen.findByLabelText("Valor por un (R$)"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar proposta" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Esta lista não está recebendo propostas"));
  });

  it("traz a proposta enviada e avisa quando a retirada falha", async () => {
    api.oportunidadeDetalhe.mockResolvedValue(enviada);
    api.retirarProposta.mockRejectedValue(new Error("Sem conexão com o servidor"));
    abrir();
    expect(await screen.findByDisplayValue("12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Atualizar proposta" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Retirar proposta" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Sem conexão com o servidor"));
    expect(api.retirarProposta).toHaveBeenCalledWith("p1");
  });

  it("não deixa editar quando a lista não está mais aberta", async () => {
    api.oportunidadeDetalhe.mockResolvedValue({ ...enviada, status: "contratada" });
    abrir();
    expect(await screen.findByText("Esta lista não recebe mais alterações de proposta.")).toBeInTheDocument();
    expect(screen.getByLabelText("Valor por un (R$)")).toBeDisabled();
    expect(screen.queryByRole("button", { name: /proposta/ })).not.toBeInTheDocument();
  });

  it("o prazo de propostas vale até o fim do dia: ontem bloqueia, hoje deixa enviar", async () => {
    api.oportunidadeDetalhe.mockResolvedValue({ ...aberta, prazo_propostas: dataISO(-1) });
    const { unmount } = abrir();
    expect(await screen.findByText("Esta lista não recebe mais alterações de proposta.")).toBeInTheDocument();
    unmount();
    api.oportunidadeDetalhe.mockResolvedValue({ ...aberta, prazo_propostas: dataISO(0) });
    abrir();
    expect(await screen.findByRole("button", { name: "Enviar proposta" })).toBeInTheDocument();
  });

  it("envia a validade escolhida e não envia sem validade nem com prazo de execução 0", async () => {
    api.oportunidadeDetalhe.mockResolvedValue(aberta);
    api.enviarProposta.mockResolvedValue("p1");
    abrir();
    fireEvent.change(await screen.findByLabelText("Valor por un (R$)"), { target: { value: "10" } });
    const enviar = screen.getByRole("button", { name: "Enviar proposta" });
    fireEvent.change(screen.getByLabelText("Proposta válida até"), { target: { value: "" } });
    expect(enviar).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Proposta válida até"), { target: { value: "2026-12-31" } });
    fireEvent.change(screen.getByLabelText("Prazo de execução (dias)"), { target: { value: "0" } });
    expect(enviar).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Prazo de execução (dias)"), { target: { value: "3" } });
    fireEvent.click(enviar);
    await waitFor(() => expect(api.enviarProposta).toHaveBeenCalledTimes(1));
    expect(api.enviarProposta.mock.calls[0][0]).toMatchObject({ validade: "2026-12-31", prazo_execucao_dias: 3 });
  });

  it("carrega a validade e o prazo da proposta enviada", async () => {
    api.oportunidadeDetalhe.mockResolvedValue(enviada);
    abrir();
    expect(await screen.findByLabelText("Proposta válida até")).toHaveValue("2026-12-30");
    expect(screen.getByLabelText("Prazo de execução (dias)")).toHaveValue(5);
  });

  it("a proposta retirada pode ser enviada de novo", async () => {
    api.oportunidadeDetalhe.mockResolvedValue({ ...enviada, minha_proposta: { ...enviada.minha_proposta!, status: "retirada" } });
    abrir();
    expect(await screen.findByRole("button", { name: "Enviar proposta" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Retirar proposta" })).not.toBeInTheDocument();
  });
});

/* O jsdom não calcula cores: o contraste fica de fora aqui, como em acessibilidade.test.tsx (#28). */
async function violacoes() {
  const r = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
    // A tela é montada sem o Layout, então a regra "region" (conteúdo fora de landmark) não se aplica aqui.
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

describe("axe no detalhe da oportunidade", () => {
  vi.setConfig({ testTimeout: 30_000 });

  it("sem violações com a lista aberta e um item bloqueado", async () => {
    api.oportunidadeDetalhe.mockResolvedValue(aberta);
    abrir();
    await screen.findByText("Exige NR-10 (elétrica) aprovado");
    expect(screen.getByRole("heading", { level: 2, name: "Itens e valores" })).toBeInTheDocument();
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações com a proposta enviada", async () => {
    api.oportunidadeDetalhe.mockResolvedValue(enviada);
    abrir();
    await screen.findByRole("button", { name: "Retirar proposta" });
    expect(screen.getByRole("heading", { level: 2, name: "Sua proposta" })).toBeInTheDocument();
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações com a lista fechada e os campos desabilitados", async () => {
    api.oportunidadeDetalhe.mockResolvedValue({ ...enviada, status: "contratada" });
    abrir();
    await screen.findByText("Esta lista não recebe mais alterações de proposta.");
    expect(await violacoes()).toEqual([]);
  });
});

/* Fim de detalhe-oportunidade.test.tsx */
