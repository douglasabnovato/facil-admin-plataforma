/*
 * comparativo.test.tsx — o comparativo de propostas com a API simulada (#29): carregamento, erro com
 * "Tentar de novo", bloqueio até o mínimo (RN05) com a barra de progresso, propostas lado a lado,
 * menor valor por item, escolha direta e pelo conselho (RN06), falha da escolha e axe com dados.
 * Não depende do Supabase publicado (#2).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { Route, Routes } from "react-router-dom";
import type { Comparativo, PropostaComparativo } from "@/lib/tipos";
import { Progress } from "@/components/ui/progress";
import { montar } from "./apoio";

const api = vi.hoisted(() => ({
  comparativo: vi.fn(),
  escolherProposta: vi.fn(),
  toastErro: vi.fn(),
}));

vi.mock("@/features/propostas/api", async (original) => ({
  ...(await original<object>()), comparativo: api.comparativo, escolherProposta: api.escolherProposta,
}));
vi.mock("sonner", async (original) => {
  const real = await original<typeof import("sonner")>();
  return { ...real, toast: Object.assign(vi.fn(), real.toast, { error: api.toastErro, success: vi.fn() }) };
});

import { ComparativoLista } from "@/features/propostas/Comparativo";

/* Dados fictícios: 2 itens e 3 propostas, em ordem de valor total como vem do banco. */
const prop = (id: string, nome: string, valor: number, itens: Array<[string, number]>, extra: Partial<PropostaComparativo> = {}): PropostaComparativo => ({
  id, status: "enviada", valor_total: valor, prazo_execucao_dias: 5, validade: "2026-12-30", condicoes: null, enviada_em: "2026-11-03",
  fornecedor: { id: `f-${id}`, nome, verificado: false, cidade: "Campinas", uf: "SP", nota: null, avaliacoes: 0 },
  score: 80, motivos: null, itens: itens.map(([item_id, valor_unitario]) => ({ item_id, valor_unitario, observacao: null })), ...extra,
});

const liberado: Comparativo = {
  liberado: true, recebidas: 3, minimo: 3, prazo_propostas: "2026-12-10", limite_conselho: 5000, conselheiros: 2, pode_escolher: true,
  itens: [
    { id: "i1", descricao: "Lâmpada LED", quantidade: 10, unidade_medida: "un", categoria: "Elétrica" },
    { id: "i2", descricao: "Quadro de força", quantidade: 1, unidade_medida: "un", categoria: "Elétrica" },
  ],
  propostas: [
    prop("p1", "Luz Certa", 900, [["i1", 20], ["i2", 700]], {
      fornecedor: { id: "f1", nome: "Luz Certa", verificado: true, cidade: "Campinas", uf: "SP", nota: 4.5, avaliacoes: 12 },
      condicoes: "Pagamento em 2 vezes",
    }),
    prop("p2", "Volt Serviços", 1200, [["i1", 15], ["i2", 1050]]),
    prop("p3", "Fio Novo", 8000, [["i1", 30]], { status: "recusada" }),
  ],
};

const bloqueado: Comparativo = { ...liberado, liberado: false, recebidas: 2, propostas: [] };

function abrir({ escopo = "condominio", statusLista = "aberta" }: { escopo?: "condominio" | "unidade"; statusLista?: string } = {}) {
  return montar(
    <Routes>
      <Route path="/listas/:id" element={<ComparativoLista listaId="l1" escopo={escopo} statusLista={statusLista} />} />
      <Route path="/contratacoes/:id" element={<p>Página da contratação</p>} />
    </Routes>,
    { rota: "/listas/l1" },
  );
}

/* O cartão de cada proposta é um item da lista de propostas. */
const cartao = (nome: string) => screen.getAllByRole("listitem").find((li) => li.querySelector("p.font-semibold")?.textContent?.startsWith(nome))!;

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
});

describe("comparativo de propostas", () => {
  it("mostra o carregamento", () => {
    api.comparativo.mockReturnValue(new Promise(() => {}));
    abrir();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando propostas");
  });

  it("mostra o erro e tenta de novo", async () => {
    api.comparativo.mockRejectedValueOnce(new Error("Falha de rede")).mockResolvedValue(liberado);
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha de rede");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("heading", { level: 2, name: "Comparativo · 3 proposta(s)" })).toBeInTheDocument();
    expect(api.comparativo).toHaveBeenCalledTimes(2);
    expect(api.comparativo).toHaveBeenLastCalledWith("l1");
  });

  it("fica bloqueado até o mínimo e a barra diz quanto já chegou", async () => {
    api.comparativo.mockResolvedValue(bloqueado);
    abrir();
    expect(await screen.findByRole("heading", { level: 2, name: "Comparativo" })).toBeInTheDocument();
    expect(screen.getByText(/de/, { selector: "p.text-sm" })).toHaveTextContent("2 de 3 propostas recebidas");
    expect(screen.getByText(/de/, { selector: "p.text-sm" })).toHaveTextContent("10/12/2026");
    const barra = screen.getByRole("progressbar", { name: "Propostas recebidas" });
    expect(Number(barra.getAttribute("aria-valuenow"))).toBeCloseTo(66.67, 1);
    // O leitor de tela ouve o mesmo que a tela mostra, e o desenho da barra acompanha o valor (R19 da #79).
    expect(barra).toHaveAttribute("aria-valuetext", "2 de 3 propostas");
    const desenho = (barra.firstElementChild as HTMLElement).style.transform;
    expect(Number(desenho.match(/translateX\(-([\d.]+)%\)/)?.[1])).toBeCloseTo(33.33, 1);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Escolher" })).not.toBeInTheDocument();
  });

  it("a barra não passa de 100 quando chegam mais propostas que o mínimo antes de liberar", async () => {
    api.comparativo.mockResolvedValue({ ...bloqueado, recebidas: 5 });
    abrir();
    const barra = await screen.findByRole("progressbar", { name: "Propostas recebidas" });
    expect(barra).toHaveAttribute("aria-valuenow", "100");
    expect((barra.firstElementChild as HTMLElement).style.transform).toBe("translateX(-0%)");
  });

  it("com mínimo 0, a barra segue com um valor válido em vez de NaN ou infinito", async () => {
    api.comparativo.mockResolvedValue({ ...bloqueado, recebidas: 0, minimo: 0 });
    const { unmount } = abrir();
    expect(await screen.findByRole("progressbar", { name: "Propostas recebidas" })).toHaveAttribute("aria-valuenow", "0");
    unmount();
    api.comparativo.mockResolvedValue({ ...bloqueado, recebidas: 2, minimo: 0 });
    abrir();
    expect(await screen.findByRole("progressbar", { name: "Propostas recebidas" })).toHaveAttribute("aria-valuenow", "100");
  });
});

/* O componente da barra, usado no comparativo e na votação do conselho. */
describe("barra de progresso", () => {
  it.each([[-5, "0"], [150, "100"], [Number.NaN, "0"], [40, "40"]])("o valor %s vira %s", (valor, esperado) => {
    render(<Progress value={valor} aria-label="Barra" />);
    expect(screen.getByRole("progressbar", { name: "Barra" })).toHaveAttribute("aria-valuenow", esperado);
  });

  it("sem valor, fica indeterminada", () => {
    render(<Progress aria-label="Barra" />);
    expect(screen.getByRole("progressbar", { name: "Barra" })).not.toHaveAttribute("aria-valuenow");
  });

  it("mostra as propostas lado a lado, com o menor preço, a nota e as condições", async () => {
    api.comparativo.mockResolvedValue(liberado);
    abrir();
    await screen.findByRole("heading", { level: 2, name: "Comparativo · 3 proposta(s)" });
    const primeira = cartao("Luz Certa");
    expect(within(primeira).getByText("Menor preço")).toBeInTheDocument();
    expect(within(primeira).getByLabelText("Verificado")).toBeInTheDocument();
    expect(within(primeira).getByText(/4,5 \(12\)/)).toBeInTheDocument();
    expect(within(primeira).getByText("Pagamento em 2 vezes")).toBeInTheDocument();
    expect(within(cartao("Volt Serviços")).queryByText("Menor preço")).not.toBeInTheDocument();
    expect(within(cartao("Volt Serviços")).getByText("Sem avaliações")).toBeInTheDocument();
    expect(within(cartao("Fio Novo")).getByText("Não escolhida")).toBeInTheDocument();
  });

  it("destaca o menor valor de cada item e marca o item que a proposta não cotou", async () => {
    api.comparativo.mockResolvedValue(liberado);
    abrir();
    const tabela = await screen.findByRole("table");
    const [, lampada, quadro] = within(tabela).getAllByRole("row");
    const celulas = (linha: HTMLElement) => within(linha).getAllByRole("cell").slice(1);
    // Lâmpada: 10 un × R$ 20 / 15 / 30. O menor é o da Volt (R$ 150,00).
    expect(celulas(lampada).map((c) => c.textContent?.replace(/\s/g, " "))).toEqual(["R$ 200,00", "R$ 150,00", "R$ 300,00"]);
    expect(celulas(lampada).map((c) => c.classList.contains("text-success"))).toEqual([false, true, false]);
    // Quadro: 1 un × R$ 700 / 1.050. A Fio Novo não cotou.
    expect(celulas(quadro)[2]).toHaveTextContent("não cotou");
    expect(celulas(quadro).map((c) => c.classList.contains("text-success"))).toEqual([true, false, false]);
  });

  it("escolhe direto abaixo do limite do conselho e abre a contratação", async () => {
    api.comparativo.mockResolvedValue(liberado);
    api.escolherProposta.mockResolvedValue("k9");
    abrir();
    await screen.findByRole("table");
    fireEvent.click(within(cartao("Luz Certa")).getByRole("button", { name: "Escolher" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo).toHaveTextContent("Escolher Luz Certa?");
    expect(dialogo).toHaveTextContent("aprovada na hora");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Confirmar escolha" }));
    expect(await screen.findByText("Página da contratação")).toBeInTheDocument();
    expect(api.escolherProposta).toHaveBeenCalledTimes(1);
    expect(api.escolherProposta.mock.calls[0][0]).toBe("p1");
  });

  it("acima do limite, numa lista do condomínio com conselheiros, a escolha vai ao conselho", async () => {
    api.comparativo.mockResolvedValue({ ...liberado, limite_conselho: 1000 });
    abrir();
    await screen.findByRole("table");
    fireEvent.click(within(cartao("Volt Serviços")).getByRole("button", { name: "Escolher" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(dialogo).toHaveTextContent("vai para o conselho (2 conselheiro(s))");
    expect(within(dialogo).getByRole("button", { name: "Enviar ao conselho" })).toBeInTheDocument();
  });

  it("na lista da unidade, mesmo acima do limite, a escolha é direta e vai para a proposta clicada", async () => {
    api.comparativo.mockResolvedValue({ ...liberado, limite_conselho: 1000 });
    api.escolherProposta.mockResolvedValue("k8");
    abrir({ escopo: "unidade" });
    await screen.findByRole("table");
    fireEvent.click(within(cartao("Volt Serviços")).getByRole("button", { name: "Escolher" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirmar escolha" }));
    expect(await screen.findByText("Página da contratação")).toBeInTheDocument();
    expect(api.escolherProposta.mock.calls[0][0]).toBe("p2");
  });

  it("avisa quando a escolha falha e fica no comparativo", async () => {
    api.comparativo.mockResolvedValue(liberado);
    api.escolherProposta.mockRejectedValue(new Error("Esta proposta não está mais disponível"));
    abrir();
    await screen.findByRole("table");
    fireEvent.click(within(cartao("Luz Certa")).getByRole("button", { name: "Escolher" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Confirmar escolha" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Esta proposta não está mais disponível"));
    expect(screen.queryByText("Página da contratação")).not.toBeInTheDocument();
  });

  it("não deixa escolher a proposta já recusada", async () => {
    api.comparativo.mockResolvedValue(liberado);
    abrir();
    await screen.findByRole("table");
    expect(within(cartao("Fio Novo")).getByRole("button", { name: "Escolher" })).toBeDisabled();
    expect(within(cartao("Luz Certa")).getByRole("button", { name: "Escolher" })).toBeEnabled();
  });

  it("sem o direito de escolher, ou com a lista fora de aberta, não mostra o botão", async () => {
    api.comparativo.mockResolvedValue({ ...liberado, pode_escolher: false });
    const { unmount } = abrir();
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: "Escolher" })).not.toBeInTheDocument();
    unmount();
    api.comparativo.mockResolvedValue(liberado);
    abrir({ statusLista: "em_contratacao" });
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: "Escolher" })).not.toBeInTheDocument();
  });
});

/* O jsdom não calcula cores: o contraste fica de fora aqui, como em acessibilidade.test.tsx (#28). */
async function violacoes() {
  const r = await axe.run(document.body, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
    // O componente é montado sem o Layout, então a regra "region" (conteúdo fora de landmark) não se aplica aqui.
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

describe("axe no comparativo", () => {
  vi.setConfig({ testTimeout: 30_000 });

  it("sem violações com o comparativo bloqueado", async () => {
    api.comparativo.mockResolvedValue(bloqueado);
    abrir();
    await screen.findByRole("progressbar");
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações com as propostas lado a lado", async () => {
    api.comparativo.mockResolvedValue(liberado);
    abrir();
    await screen.findByRole("table");
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações com a confirmação da escolha aberta", async () => {
    api.comparativo.mockResolvedValue(liberado);
    abrir();
    await screen.findByRole("table");
    fireEvent.click(within(cartao("Luz Certa")).getByRole("button", { name: "Escolher" }));
    await screen.findByRole("alertdialog");
    expect(await violacoes()).toEqual([]);
  });
});

/* Fim de comparativo.test.tsx */
