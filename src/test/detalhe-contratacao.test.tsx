/*
 * detalhe-contratacao.test.tsx — a tela de detalhe da contratação com a API simulada (#29):
 * carregamento, erro de cada consulta com "Tentar de novo", contratação inexistente, falha das ações
 * (votar, mudar a situação, avaliar) e axe com dados. Não depende do Supabase publicado (#2).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { Route, Routes } from "react-router-dom";
import type { Contatos, MinhaContratacao, Perfil } from "@/lib/tipos";
import { contratacao, montar, perfilFornecedor } from "./apoio";

const api = vi.hoisted(() => ({
  minhasContratacoes: vi.fn(),
  comentariosVotos: vi.fn(),
  votar: vi.fn(),
  atualizarContratacao: vi.fn(),
  contatos: vi.fn(),
  avaliar: vi.fn(),
  toastErro: vi.fn(),
}));

vi.mock("@/features/contratacoes/api", () => api);
vi.mock("sonner", async (original) => {
  const real = await original<typeof import("sonner")>();
  return { ...real, toast: Object.assign(vi.fn(), real.toast, { error: api.toastErro, success: vi.fn() }) };
});

import ContratacaoDetalhe from "@/features/contratacoes/ContratacaoDetalhe";

const contatos: Contatos = {
  condominio: { nome: "Residencial Ipês", cep: "13000000", logradouro: "Rua das Flores", numero: "10", bairro: "Cambuí", cidade: "Campinas", uf: "SP", unidade: null },
  responsaveis: [{ nome: "Ana Souza", telefone: null, papel: "sindico" }],
  fornecedor: { nome: "Lima Serviços", razao_social: "Lima Serviços Ltda", documento: "00000000000000", telefone: null, email: null, cidade: "Campinas", uf: "SP" },
};

const aprovada: MinhaContratacao = { ...contratacao, status: "aprovada", pode_votar: false };
const concluida: MinhaContratacao = { ...contratacao, status: "concluida", pode_votar: false };

function abrir(id = "k1", perfil?: Perfil) {
  return montar(
    <Routes>
      <Route path="/contratacoes/:id" element={<ContratacaoDetalhe />} />
    </Routes>,
    { rota: `/contratacoes/${id}`, ...(perfil ? { perfil } : {}) },
  );
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.comentariosVotos.mockResolvedValue([]);
});

describe("detalhe da contratação", () => {
  it("mostra o carregamento", () => {
    api.minhasContratacoes.mockReturnValue(new Promise(() => {}));
    abrir();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
  });

  it("mostra o erro da contratação e tenta de novo", async () => {
    api.minhasContratacoes.mockRejectedValueOnce(new Error("Falha de rede")).mockResolvedValue([contratacao]);
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha de rede");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("heading", { name: "Manutenção elétrica" })).toBeInTheDocument();
    expect(api.minhasContratacoes).toHaveBeenCalledTimes(2);
  });

  it("avisa quando a contratação não existe ou não é acessível", async () => {
    api.minhasContratacoes.mockResolvedValue([contratacao]);
    abrir("outra");
    expect(await screen.findByRole("alert")).toHaveTextContent("Contratação não encontrada ou sem acesso.");
    expect(screen.queryByRole("heading", { name: "Manutenção elétrica" })).not.toBeInTheDocument();
  });

  it("mostra o erro dos comentários da votação e tenta a mesma consulta de novo", async () => {
    api.minhasContratacoes.mockResolvedValue([contratacao]);
    api.comentariosVotos.mockReset();
    api.comentariosVotos
      .mockRejectedValueOnce(new Error("Sem conexão com o servidor"))
      .mockResolvedValue([{ aprova: true, comentario: "Preço justo", created_at: "2026-11-05" }]);
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Sem conexão com o servidor");
    // Os botões de voto seguem disponíveis: a falha dos comentários não trava a votação.
    expect(screen.getByRole("button", { name: /Aprovar/ })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Preço justo")).toBeInTheDocument();
    expect(api.comentariosVotos).toHaveBeenCalledTimes(2);
    expect(api.comentariosVotos).toHaveBeenLastCalledWith("k1");
    expect(api.minhasContratacoes).toHaveBeenCalledTimes(1);
  });

  it("a barra de votos diz o progresso ao leitor de tela e não passa de 100 (R19 da #79)", async () => {
    // 1 de 2 votos necessários (3 conselheiros): metade.
    api.minhasContratacoes.mockResolvedValue([contratacao]);
    const { unmount } = abrir();
    const barra = await screen.findByRole("progressbar", { name: "Votos a favor" });
    expect(barra).toHaveAttribute("aria-valuenow", "50");
    expect(barra).toHaveAttribute("aria-valuetext", "1 de 2 votos necessários");
    unmount();
    // Mais votos "sim" que o necessário (conselheiros que saíram depois de votar): a barra para em 100.
    api.minhasContratacoes.mockResolvedValue([{ ...contratacao, votos_sim: 3, conselheiros: 2 }]);
    abrir();
    const cheia = await screen.findByRole("progressbar", { name: "Votos a favor" });
    expect(cheia).toHaveAttribute("aria-valuenow", "100");
    expect(cheia).toHaveAttribute("aria-valuetext", "3 de 2 votos necessários");
  });

  it("avisa quando o voto falha", async () => {
    api.minhasContratacoes.mockResolvedValue([contratacao]);
    api.votar.mockRejectedValue(new Error("A votação já foi encerrada."));
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: /Aprovar/ }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("A votação já foi encerrada."));
    expect(api.votar).toHaveBeenCalledWith("k1", true, "");
  });

  it("mostra o erro dos contatos e tenta a mesma consulta de novo", async () => {
    api.minhasContratacoes.mockResolvedValue([aprovada]);
    api.contatos.mockRejectedValueOnce(new Error("Falha ao buscar os contatos")).mockResolvedValue(contatos);
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha ao buscar os contatos");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Liberados porque a contratação foi aprovada.")).toBeInTheDocument();
    expect(api.contatos).toHaveBeenCalledTimes(2);
    expect(api.contatos).toHaveBeenLastCalledWith("k1");
    expect(api.minhasContratacoes).toHaveBeenCalledTimes(1);
  });

  it("avisa quando a mudança de situação falha", async () => {
    api.minhasContratacoes.mockResolvedValue([aprovada]);
    api.contatos.mockResolvedValue(contatos);
    api.atualizarContratacao.mockRejectedValue(new Error("Sem permissão para concluir."));
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Concluir serviço" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Sem permissão para concluir."));
    expect(api.atualizarContratacao).toHaveBeenCalledWith("k1", "concluida");
  });

  it("avisa quando a avaliação falha", async () => {
    api.minhasContratacoes.mockResolvedValue([{ ...concluida, lado: "fornecedor", pode_gerir: false }]);
    api.contatos.mockResolvedValue(contatos);
    api.avaliar.mockRejectedValue(new Error("Avaliação já registrada."));
    abrir("k1", perfilFornecedor);
    fireEvent.click(await screen.findByRole("radio", { name: "4 estrelas" }));
    fireEvent.click(screen.getByRole("button", { name: "Enviar avaliação" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Avaliação já registrada."));
    expect(api.avaliar).toHaveBeenCalledWith("k1", 4, "");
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

describe("axe no detalhe da contratação", () => {
  vi.setConfig({ testTimeout: 30_000 });

  it("sem violações na votação do conselho", async () => {
    api.minhasContratacoes.mockResolvedValue([contratacao]);
    api.comentariosVotos.mockResolvedValue([{ aprova: false, comentario: "Prazo longo", created_at: "2026-11-05" }]);
    abrir();
    await screen.findByText("Prazo longo");
    expect(screen.getByRole("heading", { level: 2, name: "Aprovação do conselho" })).toBeInTheDocument();
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações com os contatos liberados", async () => {
    api.minhasContratacoes.mockResolvedValue([aprovada]);
    api.contatos.mockResolvedValue(contatos);
    abrir();
    await screen.findByText("Liberados porque a contratação foi aprovada.");
    expect(screen.getByRole("heading", { level: 2, name: "Contatos" })).toBeInTheDocument();
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações na avaliação", async () => {
    api.minhasContratacoes.mockResolvedValue([{ ...concluida, lado: "fornecedor", pode_gerir: false }]);
    api.contatos.mockResolvedValue(contatos);
    abrir("k1", perfilFornecedor);
    await screen.findByRole("radiogroup", { name: "Nota" });
    expect(screen.getByRole("heading", { level: 2, name: "Avalie o condomínio" })).toBeInTheDocument();
    expect(await violacoes()).toEqual([]);
  });
});

/* Fim de detalhe-contratacao.test.tsx */
