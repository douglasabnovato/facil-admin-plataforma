/*
 * detalhe-condominio.test.tsx — a tela de detalhe do condomínio com a API simulada (#29): carregamento,
 * erro com "Tentar de novo", falha dos meus condomínios e dos membros, regras de compra (validação e
 * falha), código de convite (copiar, gerar novo e falhas), gestão de membros por papel e axe com dados.
 * Não depende do Supabase publicado (#2).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { Route, Routes } from "react-router-dom";
import type { Condominio, Membro } from "@/lib/tipos";
import { condominio, montar } from "./apoio";

const api = vi.hoisted(() => ({
  buscarCondominio: vi.fn(),
  meusCondominios: vi.fn(),
  membrosCondominio: vi.fn(),
  gerenciarMembro: vi.fn(),
  novoCodigoConvite: vi.fn(),
  atualizarCondominio: vi.fn(),
  toastErro: vi.fn(),
  toastOk: vi.fn(),
}));

vi.mock("@/features/organizacoes/api", async (original) => ({
  ...(await original<object>()),
  buscarCondominio: api.buscarCondominio,
  meusCondominios: api.meusCondominios,
  membrosCondominio: api.membrosCondominio,
  gerenciarMembro: api.gerenciarMembro,
  novoCodigoConvite: api.novoCodigoConvite,
  atualizarCondominio: api.atualizarCondominio,
}));
vi.mock("sonner", async (original) => {
  const real = await original<typeof import("sonner")>();
  return { ...real, toast: Object.assign(vi.fn(), real.toast, { error: api.toastErro, success: api.toastOk }) };
});

import CondominioDetalhe from "@/features/organizacoes/CondominioDetalhe";

/* Dados fictícios. Quem vê é a síndica Ana (u1). */
const cond: Condominio = {
  id: "c1", nome: "Residencial Ipês", cnpj: null, cep: "13000000", logradouro: "Rua das Flores", numero: "10", bairro: "Cambuí",
  cidade: "Campinas", uf: "SP", latitude: null, longitude: null, unidades: 40, min_propostas: 3, limite_conselho: 5000, administradora_id: null,
};
const membros: Membro[] = [
  { user_id: "u5", nome: "Carla Dias", papel: "condomino", unidade: "Bloco B, 202", status: "pendente", eu: false },
  { user_id: "u1", nome: "Ana Souza", papel: "sindico", unidade: "Bloco A, 101", status: "ativo", eu: true },
  { user_id: "u2", nome: "Bruno Reis", papel: "conselheiro", unidade: "Bloco A, 102", status: "ativo", eu: false },
];
const morador = { ...condominio, papel: "condomino" as const, codigo_convite: null };

function abrir(id = "c1") {
  return montar(
    <Routes>
      <Route path="/condominios/:id" element={<CondominioDetalhe />} />
    </Routes>,
    { rota: `/condominios/${id}` },
  );
}

/* As abas do Radix trocam no mousedown do botão principal. Espera a tela carregar antes de trocar:
 * a aba inicial depende dos pedidos pendentes, então cada teste escolhe a sua. */
async function aba(nome: RegExp) {
  fireEvent.mouseDown(await screen.findByRole("tab", { name: nome }), { button: 0 });
  await waitFor(() => expect(screen.getByRole("tab", { name: nome })).toHaveAttribute("aria-selected", "true"));
}
const geral = () => aba(/Visão geral/);

const areaOriginal = Object.getOwnPropertyDescriptor(navigator, "clipboard");
function areaDeTransferencia(valor: unknown) {
  Object.defineProperty(navigator, "clipboard", { value: valor, configurable: true });
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.buscarCondominio.mockResolvedValue(cond);
  api.meusCondominios.mockResolvedValue([condominio]);
  api.membrosCondominio.mockResolvedValue(membros);
});

afterEach(() => {
  if (areaOriginal) Object.defineProperty(navigator, "clipboard", areaOriginal);
  else delete (navigator as { clipboard?: unknown }).clipboard;
});

describe("detalhe do condomínio", () => {
  it("mostra o carregamento", () => {
    api.buscarCondominio.mockReturnValue(new Promise(() => {}));
    abrir();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
  });

  it("mostra o erro e tenta de novo", async () => {
    api.buscarCondominio.mockReset();
    api.buscarCondominio.mockRejectedValueOnce(new Error("Falha de rede")).mockResolvedValue(cond);
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha de rede");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Residencial Ipês" })).toBeInTheDocument();
    expect(api.buscarCondominio).toHaveBeenCalledTimes(2);
    expect(api.buscarCondominio).toHaveBeenLastCalledWith("c1");
  });

  it("mostra a falha dos meus condomínios e tenta a mesma consulta de novo, em vez de esconder o convite", async () => {
    api.meusCondominios.mockReset();
    api.meusCondominios.mockRejectedValueOnce(new Error("Sem conexão com o servidor")).mockResolvedValue([condominio]);
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Sem conexão com o servidor");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByLabelText("Código de convite")).toHaveTextContent("ABCD1234");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(api.meusCondominios).toHaveBeenCalledTimes(2);
    expect(api.buscarCondominio).toHaveBeenCalledTimes(1);
  });

  it("para o gestor, mostra o endereço, o convite, as regras e o atalho de nova necessidade", async () => {
    abrir();
    await geral();
    expect(await screen.findByText("Rua das Flores, 10 · Cambuí · Campinas/SP")).toBeInTheDocument();
    expect(await screen.findByLabelText("Código de convite")).toHaveTextContent("ABCD1234");
    expect(screen.getByRole("link", { name: "Nova necessidade" })).toHaveAttribute("href", "/listas/nova?condominio=c1");
    expect(screen.getByLabelText("Mínimo de propostas para comparar")).toBeEnabled();
    expect(screen.getByRole("button", { name: "Salvar regras" })).toBeEnabled();
    expect(screen.getByText("R$ 5.000,00")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Membros (1)" })).toBeInTheDocument();
  });

  it("a administradora também gere: vê o convite, salva as regras e aprova pedidos", async () => {
    api.meusCondominios.mockResolvedValue([{ ...condominio, papel: "administradora" }]);
    abrir();
    await geral();
    expect(await screen.findByLabelText("Código de convite")).toHaveTextContent("ABCD1234");
    expect(screen.getByRole("button", { name: "Salvar regras" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Nova necessidade" })).toBeInTheDocument();
    await aba(/Membros/);
    expect(await screen.findByRole("button", { name: "Aprovar como condômino" })).toBeInTheDocument();
  });

  it("para o morador, esconde o convite e as ações e só sugere necessidade", async () => {
    api.meusCondominios.mockResolvedValue([morador]);
    abrir();
    expect(await screen.findByRole("link", { name: "Sugerir necessidade" })).toBeInTheDocument();
    expect(screen.getByText("O código fica com o síndico ou a administradora.")).toBeInTheDocument();
    expect(screen.getByLabelText("Mínimo de propostas para comparar")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Salvar regras" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Membros" })).toBeInTheDocument();
    await aba(/Membros/);
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
    expect(screen.queryByText("Pedidos de entrada")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Aprovar|Recusar|Remover/ })).not.toBeInTheDocument();
  });
});

describe("regras de compra", () => {
  it("valida o mínimo inteiro de 1 a 10 e não aceita o limite vazio", async () => {
    abrir();
    await geral();
    const minimo = await screen.findByLabelText("Mínimo de propostas para comparar");
    const limite = screen.getByLabelText("Aprovação do conselho acima de (R$)");
    const salvar = screen.getByRole("button", { name: "Salvar regras" });
    for (const v of ["", "0", "11", "2.5"]) {
      fireEvent.change(minimo, { target: { value: v } });
      expect(salvar, `mínimo "${v}"`).toBeDisabled();
    }
    // As bordas valem: 1 e 10 deixam salvar (R19 da #81).
    for (const v of ["1", "10", "4"]) {
      fireEvent.change(minimo, { target: { value: v } });
      expect(salvar, `mínimo "${v}"`).toBeEnabled();
    }
    for (const v of ["", "abc", "-1"]) {
      fireEvent.change(limite, { target: { value: v } });
      expect(salvar, `limite "${v}"`).toBeDisabled();
    }
  });

  it("salva o limite escrito como \"1.000,50\"", async () => {
    api.atualizarCondominio.mockResolvedValue(undefined);
    abrir();
    await geral();
    fireEvent.change(await screen.findByLabelText("Mínimo de propostas para comparar"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Aprovação do conselho acima de (R$)"), { target: { value: "1.000,50" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar regras" }));
    await waitFor(() => expect(api.atualizarCondominio).toHaveBeenCalledWith("c1", { min_propostas: 4, limite_conselho: 1000.5 }));
    await waitFor(() => expect(api.toastOk).toHaveBeenCalledWith("Regras atualizadas"));
  });

  it("salva \"1.000\" como mil reais, não R$ 1, e trava o botão enquanto salva (R19 da #81)", async () => {
    let concluir: () => void = () => {};
    api.atualizarCondominio.mockReturnValue(new Promise<void>((ok) => { concluir = ok; }));
    abrir();
    await geral();
    fireEvent.change(await screen.findByLabelText("Aprovação do conselho acima de (R$)"), { target: { value: "1.000" } });
    const salvar = screen.getByRole("button", { name: "Salvar regras" });
    fireEvent.click(salvar);
    await waitFor(() => expect(salvar).toBeDisabled());
    fireEvent.click(salvar);
    expect(api.atualizarCondominio).toHaveBeenCalledTimes(1);
    expect(api.atualizarCondominio).toHaveBeenCalledWith("c1", { min_propostas: 3, limite_conselho: 1000 });
    concluir();
    await waitFor(() => expect(salvar).toBeEnabled());
  });

  it("avisa quando salvar falha", async () => {
    api.atualizarCondominio.mockRejectedValue(new Error("Sem permissão para alterar o condomínio"));
    abrir();
    await geral();
    fireEvent.click(await screen.findByRole("button", { name: "Salvar regras" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Sem permissão para alterar o condomínio"));
  });
});

describe("código de convite", () => {
  it("copia o código", async () => {
    const escrever = vi.fn().mockResolvedValue(undefined);
    areaDeTransferencia({ writeText: escrever });
    abrir();
    await geral();
    fireEvent.click(await screen.findByRole("button", { name: "Copiar código" }));
    await waitFor(() => expect(api.toastOk).toHaveBeenCalledWith("Código copiado"));
    expect(escrever).toHaveBeenCalledWith("ABCD1234");
  });

  it("sem a área de transferência, avisa em vez de dizer que copiou", async () => {
    areaDeTransferencia(undefined);
    abrir();
    await geral();
    fireEvent.click(await screen.findByRole("button", { name: "Copiar código" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Não foi possível copiar. Selecione o código e copie à mão."));
    expect(api.toastOk).not.toHaveBeenCalled();
  });

  it("com a permissão negada, avisa em vez de dizer que copiou", async () => {
    areaDeTransferencia({ writeText: vi.fn().mockRejectedValue(new Error("NotAllowedError")) });
    abrir();
    await geral();
    fireEvent.click(await screen.findByRole("button", { name: "Copiar código" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Não foi possível copiar. Selecione o código e copie à mão."));
    expect(api.toastOk).not.toHaveBeenCalled();
  });

  it("gera um código novo e avisa quando falha", async () => {
    api.novoCodigoConvite.mockResolvedValueOnce("EFGH5678").mockRejectedValueOnce(new Error("Só o síndico gera o código"));
    abrir();
    await geral();
    fireEvent.click(await screen.findByRole("button", { name: "Gerar novo código" }));
    await waitFor(() => expect(api.toastOk).toHaveBeenCalledWith("Novo código gerado. O anterior deixou de valer."));
    expect(api.novoCodigoConvite).toHaveBeenCalledWith("c1");
    await waitFor(() => expect(screen.getByRole("button", { name: "Gerar novo código" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Gerar novo código" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Só o síndico gera o código"));
  });
});

describe("membros", () => {
  it("o gestor aprova como condômino ou conselheiro e recusa o pedido de entrada", async () => {
    api.gerenciarMembro.mockResolvedValue(undefined);
    abrir();
    await aba(/Membros/);
    const pedidos = (await screen.findByText("Pedidos de entrada")).closest("div.rounded-lg") as HTMLElement;
    expect(within(pedidos).getByText("Carla Dias")).toBeInTheDocument();
    expect(within(pedidos).getByText("Condômino · Bloco B, 202")).toBeInTheDocument();
    fireEvent.click(within(pedidos).getByRole("button", { name: "Aprovar como condômino" }));
    await waitFor(() => expect(api.gerenciarMembro).toHaveBeenLastCalledWith("c1", "u5", "aprovar", undefined));
    await waitFor(() => expect(within(pedidos).getByRole("button", { name: "Aprovar como conselheiro" })).toBeEnabled());
    fireEvent.click(within(pedidos).getByRole("button", { name: "Aprovar como conselheiro" }));
    await waitFor(() => expect(api.gerenciarMembro).toHaveBeenLastCalledWith("c1", "u5", "aprovar", "conselheiro"));
    await waitFor(() => expect(within(pedidos).getByRole("button", { name: "Recusar" })).toBeEnabled());
    fireEvent.click(within(pedidos).getByRole("button", { name: "Recusar" }));
    await waitFor(() => expect(api.gerenciarMembro).toHaveBeenLastCalledWith("c1", "u5", "recusar", undefined));
  });

  it("o gestor remove outro membro, mas não a si mesmo, e vê o papel de cada um", async () => {
    api.gerenciarMembro.mockResolvedValue(undefined);
    abrir();
    await aba(/Membros/);
    const ativos = (await screen.findByText("Membros ativos")).closest("div.rounded-lg") as HTMLElement;
    const linhas = within(ativos).getAllByRole("listitem");
    expect(linhas).toHaveLength(2);
    expect(within(linhas[0]).getByText("(você)")).toBeInTheDocument();
    expect(within(linhas[0]).queryByRole("button", { name: "Remover" })).not.toBeInTheDocument();
    expect(within(linhas[0]).getByRole("combobox", { name: "Papel de Ana Souza" })).toHaveTextContent("Síndico");
    expect(within(linhas[1]).getByRole("combobox", { name: "Papel de Bruno Reis" })).toHaveTextContent("Conselheiro");
    fireEvent.click(within(linhas[1]).getByRole("button", { name: "Remover" }));
    await waitFor(() => expect(api.gerenciarMembro).toHaveBeenCalledWith("c1", "u2", "remover", undefined));
  });

  it("o gestor troca o papel de um membro pelo seletor (R19 da #81)", async () => {
    // O Radix Select usa captura de ponteiro e scrollIntoView, que o jsdom não traz.
    const proto = Element.prototype as unknown as Record<string, unknown>;
    const faltando = ["hasPointerCapture", "releasePointerCapture", "scrollIntoView"].filter((k) => !proto[k]);
    faltando.forEach((k) => { proto[k] = () => false; });
    try {
      api.gerenciarMembro.mockResolvedValue(undefined);
      abrir();
      await aba(/Membros/);
      const seletor = await screen.findByRole("combobox", { name: "Papel de Bruno Reis" });
      fireEvent.keyDown(seletor, { key: "Enter" });
      fireEvent.click(await screen.findByRole("option", { name: "Condômino" }));
      await waitFor(() => expect(api.gerenciarMembro).toHaveBeenCalledWith("c1", "u2", "papel", "condomino"));
    } finally {
      faltando.forEach((k) => { delete proto[k]; });
    }
  });

  it("avisa quando a ação no membro falha", async () => {
    api.gerenciarMembro.mockRejectedValue(new Error("O condomínio precisa de ao menos um síndico"));
    abrir();
    await aba(/Membros/);
    fireEvent.click(await screen.findByRole("button", { name: "Recusar" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("O condomínio precisa de ao menos um síndico"));
  });

  it("mostra o erro dos membros e tenta a mesma consulta de novo", async () => {
    api.membrosCondominio.mockReset();
    api.membrosCondominio.mockRejectedValueOnce(new Error("Falha ao buscar os membros")).mockResolvedValue(membros);
    abrir();
    await screen.findByRole("heading", { level: 1, name: "Residencial Ipês" });
    await aba(/Membros/);
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha ao buscar os membros");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Bruno Reis")).toBeInTheDocument();
    expect(api.membrosCondominio).toHaveBeenCalledTimes(2);
    expect(api.membrosCondominio).toHaveBeenLastCalledWith("c1");
  });

  it("sem membros ativos, mostra o estado vazio", async () => {
    api.membrosCondominio.mockResolvedValue([membros[0]]);
    abrir();
    await screen.findByRole("heading", { level: 1, name: "Residencial Ipês" });
    await aba(/Membros/);
    expect(await screen.findByText("Nenhum membro ativo ainda.")).toBeInTheDocument();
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

describe("axe no detalhe do condomínio", () => {
  vi.setConfig({ testTimeout: 30_000 });

  it("sem violações na visão geral do gestor", async () => {
    abrir();
    await geral();
    await screen.findByLabelText("Código de convite");
    expect(screen.getByRole("heading", { level: 2, name: "Regras de compra" })).toBeInTheDocument();
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações nos membros do gestor", async () => {
    abrir();
    await aba(/Membros/);
    await screen.findByText("Pedidos de entrada");
    expect(screen.getByRole("heading", { level: 2, name: "Membros ativos" })).toBeInTheDocument();
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações na visão do morador", async () => {
    api.meusCondominios.mockResolvedValue([morador]);
    abrir();
    await screen.findByRole("link", { name: "Sugerir necessidade" });
    expect(await violacoes()).toEqual([]);
  });
});

/* Fim de detalhe-condominio.test.tsx */
