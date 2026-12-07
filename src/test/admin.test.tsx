/*
 * admin.test.tsx — a tela de administração com o Supabase simulado (#29): carregamento, erro com
 * "Tentar de novo", fila de documentos (aprovar, recusar com motivo, abrir, trava e falhas), verificação
 * de fornecedores, categorias (ativar, falha da consulta, nova categoria com validação das certificações)
 * e axe nas 3 abas. Não depende do Supabase publicado (#2).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import type { Categoria, Documento, Fornecedor } from "@/lib/tipos";
import { fornecedor, montar } from "./apoio";

type Resposta = { data?: unknown; error: { message: string } | null };
const api = vi.hoisted(() => ({
  rpc: vi.fn(),
  ler: vi.fn(),
  escrever: vi.fn(),
  linkDocumento: vi.fn(),
  toastErro: vi.fn(),
}));

/* Consulta encadeada do supabase-js: select/order/eq leem a tabela; update/insert escrevem. */
function tabela(nome: string) {
  let escrita: { tipo: "update" | "insert"; valor: unknown; filtro?: [string, unknown] } | null = null;
  const q: Record<string, unknown> = {
    select: () => q,
    order: () => q,
    eq: (c: string, v: unknown) => { if (escrita) escrita.filtro = [c, v]; return q; },
    update: (valor: unknown) => { escrita = { tipo: "update", valor }; return q; },
    insert: (valor: unknown) => { escrita = { tipo: "insert", valor }; return q; },
    then: (ok: (r: Resposta) => unknown, falha?: (e: unknown) => unknown) =>
      Promise.resolve(escrita ? api.escrever(nome, escrita) : api.ler(nome)).then(ok, falha),
  };
  return q;
}

vi.mock("@/lib/supabase", async (original) => ({ ...(await original<object>()), rpc: api.rpc, supabase: { from: tabela } }));
vi.mock("@/features/fornecedores/api", async (original) => ({ ...(await original<object>()), linkDocumento: api.linkDocumento }));
vi.mock("sonner", async (original) => {
  const real = await original<typeof import("sonner")>();
  return { ...real, toast: Object.assign(vi.fn(), real.toast, { error: api.toastErro, success: vi.fn() }) };
});

import Admin from "@/features/admin/Admin";

/* Dados fictícios. */
const fornecedores: Fornecedor[] = [
  fornecedor,
  { ...fornecedor, id: "f2", razao_social: "Souza Pinturas ME", nome_fantasia: null, documento: "12345678901", verificado: false, cidade: "Valinhos" },
];
const doc = (id: string, fornecedor_id: string, tipo: Documento["tipo"], status: Documento["status"], extra: Partial<Documento> = {}): Documento => ({
  id, fornecedor_id, tipo, arquivo_path: `${fornecedor_id}/${id}.pdf`, validade: null, status, observacao: null, created_at: "2026-11-20", ...extra,
});
const documentos = [
  doc("d1", "f1", "cnpj", "em_analise", { validade: "2027-06-30" }),
  doc("d2", "f2", "nr10", "em_analise"),
  doc("d3", "f1", "seguro", "aprovado"),
];
const categorias: Categoria[] = [
  { id: "k1", slug: "eletrica", nome: "Elétrica predial", grupo: "servico", certificacoes: ["nr10"], ativo: true },
  { id: "k2", slug: "pintura", nome: "Pintura", grupo: "servico", certificacoes: [], ativo: false },
];
const dados: Record<string, unknown[]> = { fornecedores, documentos, categorias };

const botao = (nome: string | RegExp) => screen.getByRole("button", { name: nome });
const escrever = (rotulo: string | RegExp, valor: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
const leituras = (nome: string) => api.ler.mock.calls.filter(([t]) => t === nome).length;

/* As abas do Radix trocam no mousedown do botão principal. */
async function aba(nome: RegExp) {
  fireEvent.mouseDown(await screen.findByRole("tab", { name: nome }), { button: 0 });
  await waitFor(() => expect(screen.getByRole("tab", { name: nome })).toHaveAttribute("aria-selected", "true"));
}

/* O Radix Select usa captura de ponteiro e scrollIntoView, que o jsdom não traz. */
const proto = Element.prototype as unknown as Record<string, unknown>;
const polyfills = ["hasPointerCapture", "releasePointerCapture", "scrollIntoView"].filter((k) => !proto[k]);

const abrirOriginal = window.open;
beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  polyfills.forEach((k) => { proto[k] = () => false; });
  api.ler.mockImplementation((nome: string) => ({ data: dados[nome], error: null }));
  api.escrever.mockReturnValue({ error: null });
  api.rpc.mockResolvedValue(undefined);
});
afterEach(() => {
  polyfills.forEach((k) => { delete proto[k]; });
  window.open = abrirOriginal;
});

describe("administração", () => {
  it("mostra o carregamento", () => {
    api.ler.mockReturnValue(new Promise(() => {}));
    montar(<Admin />);
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
  });

  it("mostra o erro e tenta de novo", async () => {
    let falhar = true;
    api.ler.mockImplementation((nome: string) => (falhar && nome === "documentos" ? { error: { message: "Falha de rede" } } : { data: dados[nome], error: null }));
    montar(<Admin />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha de rede");
    falhar = false;
    fireEvent.click(botao("Tentar de novo"));
    expect(await screen.findByRole("heading", { level: 1, name: "Administração" })).toBeInTheDocument();
  });
});

describe("fila de documentos", () => {
  it("mostra só os documentos em análise, com o fornecedor e a validade", async () => {
    montar(<Admin />);
    expect(await screen.findByRole("tab", { name: "Documentos (2)" })).toBeInTheDocument();
    const itens = screen.getAllByRole("listitem");
    expect(itens).toHaveLength(2);
    // Texto exato: o nome fantasia vem antes da razão social ("Lima Serviços Ltda").
    expect(within(itens[0]).getByText("Cartão CNPJ · Lima Serviços")).toBeInTheDocument();
    expect(itens[0]).toHaveTextContent("validade 30/06/2027");
    expect(itens[1]).toHaveTextContent("NR-10 (elétrica) · Souza Pinturas ME");
    expect(screen.queryByText(/Seguro de responsabilidade/)).not.toBeInTheDocument();
  });

  it("diz quando não há documento esperando", async () => {
    api.ler.mockImplementation((nome: string) => ({ data: nome === "documentos" ? [documentos[2]] : dados[nome], error: null }));
    montar(<Admin />);
    expect(await screen.findByText("Nenhum documento aguardando análise.")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Documentos (0)" })).toBeInTheDocument();
  });

  it("aprova sem observação e recusa com o motivo digitado", async () => {
    montar(<Admin />);
    const itens = await screen.findAllByRole("listitem");
    fireEvent.click(within(itens[0]).getByRole("button", { name: "Aprovar" }));
    await waitFor(() => expect(api.rpc).toHaveBeenCalledWith("revisar_documento", { p_documento: "d1", p_status: "aprovado", p_observacao: null }));
    await waitFor(() => expect(leituras("documentos")).toBe(2));

    fireEvent.change(within(itens[1]).getByRole("textbox", { name: "Observação" }), { target: { value: "Certificado ilegível" } });
    fireEvent.click(within(itens[1]).getByRole("button", { name: "Recusar" }));
    await waitFor(() => expect(api.rpc).toHaveBeenCalledWith("revisar_documento", { p_documento: "d2", p_status: "recusado", p_observacao: "Certificado ilegível" }));
  });

  it("apara o motivo, e só espaços não contam como motivo (R19 da #83)", async () => {
    montar(<Admin />);
    const itens = await screen.findAllByRole("listitem");
    fireEvent.change(within(itens[0]).getByRole("textbox", { name: "Observação" }), { target: { value: "   " } });
    fireEvent.click(within(itens[0]).getByRole("button", { name: "Recusar" }));
    await waitFor(() => expect(api.rpc).toHaveBeenCalledWith("revisar_documento", { p_documento: "d1", p_status: "recusado", p_observacao: null }));
    await waitFor(() => expect(within(itens[1]).getByRole("button", { name: "Recusar" })).toBeEnabled());
    fireEvent.change(within(itens[1]).getByRole("textbox", { name: "Observação" }), { target: { value: "  Certificado vencido  " } });
    fireEvent.click(within(itens[1]).getByRole("button", { name: "Recusar" }));
    await waitFor(() => expect(api.rpc).toHaveBeenLastCalledWith("revisar_documento", { p_documento: "d2", p_status: "recusado", p_observacao: "Certificado vencido" }));
  });

  it("o motivo digitado num documento não vai na revisão de outro (R19 da #83)", async () => {
    montar(<Admin />);
    const itens = await screen.findAllByRole("listitem");
    fireEvent.change(within(itens[1]).getByRole("textbox", { name: "Observação" }), { target: { value: "Ilegível" } });
    fireEvent.click(within(itens[0]).getByRole("button", { name: "Aprovar" }));
    await waitFor(() => expect(api.rpc).toHaveBeenCalledWith("revisar_documento", { p_documento: "d1", p_status: "aprovado", p_observacao: null }));
  });

  it("trava aprovar e recusar enquanto revisa, e não manda a revisão duas vezes", async () => {
    let concluir!: () => void;
    api.rpc.mockReturnValue(new Promise<void>((res) => { concluir = res; }));
    montar(<Admin />);
    const itens = await screen.findAllByRole("listitem");
    const aprovar = within(itens[0]).getByRole("button", { name: "Aprovar" });
    fireEvent.click(aprovar);
    await waitFor(() => expect(aprovar).toBeDisabled());
    expect(within(itens[0]).getByRole("button", { name: "Recusar" })).toBeDisabled();
    fireEvent.click(aprovar);
    expect(api.rpc).toHaveBeenCalledTimes(1);
    concluir();
    await waitFor(() => expect(leituras("documentos")).toBe(2));
  });

  it("a falha da revisão avisa", async () => {
    api.rpc.mockRejectedValue(new Error("Somente o administrador revisa documentos"));
    montar(<Admin />);
    const itens = await screen.findAllByRole("listitem");
    fireEvent.click(within(itens[0]).getByRole("button", { name: "Recusar" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Somente o administrador revisa documentos"));
    expect(within(itens[0]).getByRole("button", { name: "Recusar" })).toBeEnabled();
  });

  it("abre o arquivo num link temporário e avisa a falha", async () => {
    const abrirJanela = vi.fn();
    window.open = abrirJanela as unknown as typeof window.open;
    api.linkDocumento.mockResolvedValueOnce("https://exemplo.test/d1").mockRejectedValueOnce(new Error("Link expirado"));
    montar(<Admin />);
    const itens = await screen.findAllByRole("listitem");
    fireEvent.click(within(itens[0]).getByRole("button", { name: "Abrir" }));
    await waitFor(() => expect(abrirJanela).toHaveBeenCalledWith("https://exemplo.test/d1", "_blank", "noopener"));
    expect(api.linkDocumento).toHaveBeenCalledWith("f1/d1.pdf");
    fireEvent.click(within(itens[1]).getByRole("button", { name: "Abrir" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Link expirado"));
    expect(abrirJanela).toHaveBeenCalledTimes(1);
  });
});

describe("fornecedores", () => {
  it("lista com documento, cidade, raio, documentos aprovados e o selo", async () => {
    montar(<Admin />);
    await aba(/Fornecedores \(2\)/);
    const itens = screen.getAllByRole("listitem");
    expect(itens[0]).toHaveTextContent("Lima Serviços");
    expect(itens[0]).toHaveTextContent("00.000.000/0000-00 · Campinas/SP · raio 20 km · 1/2 documento(s) aprovado(s)");
    expect(within(itens[0]).getByLabelText("Verificado", { selector: "svg" })).toBeInTheDocument();
    expect(itens[1]).toHaveTextContent("Souza Pinturas ME");
    expect(itens[1]).toHaveTextContent("123.456.789-01 · Valinhos/SP · raio 20 km · 0/1 documento(s) aprovado(s)");
    expect(within(itens[1]).queryByLabelText("Verificado", { selector: "svg" })).not.toBeInTheDocument();
    expect(within(itens[0]).getByRole("switch", { name: "Verificado" })).toBeChecked();
    expect(within(itens[1]).getByRole("switch", { name: "Verificado" })).not.toBeChecked();
  });

  it("verifica e tira a verificação, travando enquanto salva", async () => {
    let concluir!: () => void;
    api.rpc.mockReturnValueOnce(new Promise<void>((res) => { concluir = res; })).mockResolvedValue(undefined);
    montar(<Admin />);
    await aba(/Fornecedores/);
    const itens = screen.getAllByRole("listitem");
    const souza = within(itens[1]).getByRole("switch", { name: "Verificado" });
    fireEvent.click(souza);
    await waitFor(() => expect(souza).toBeDisabled());
    fireEvent.click(souza);
    expect(api.rpc).toHaveBeenCalledTimes(1);
    expect(api.rpc).toHaveBeenCalledWith("verificar_fornecedor", { p_fornecedor: "f2", p_verificado: true });
    concluir();
    await waitFor(() => expect(souza).toBeEnabled());
    fireEvent.click(within(itens[0]).getByRole("switch", { name: "Verificado" }));
    await waitFor(() => expect(api.rpc).toHaveBeenLastCalledWith("verificar_fornecedor", { p_fornecedor: "f1", p_verificado: false }));
  });

  it("a falha da verificação avisa", async () => {
    api.rpc.mockRejectedValue(new Error("Sem permissão"));
    montar(<Admin />);
    await aba(/Fornecedores/);
    fireEvent.click(within(screen.getAllByRole("listitem")[1]).getByRole("switch", { name: "Verificado" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Sem permissão"));
  });
});

describe("categorias", () => {
  it("lista as categorias com grupo e certificação, e liga ou desliga", async () => {
    montar(<Admin />);
    await aba(/Categorias/);
    const itens = screen.getAllByRole("listitem");
    expect(itens[0]).toHaveTextContent("eletrica · servico · exige nr10");
    expect(itens[1]).toHaveTextContent("pintura · servico");
    expect(itens[1]).not.toHaveTextContent("exige");
    expect(screen.getByRole("switch", { name: "Ativa: Elétrica predial" })).toBeChecked();
    fireEvent.click(screen.getByRole("switch", { name: "Ativa: Pintura" }));
    await waitFor(() => expect(api.escrever).toHaveBeenCalledWith("categorias", { tipo: "update", valor: { ativo: true }, filtro: ["id", "k2"] }));
    await waitFor(() => expect(leituras("categorias")).toBe(2));
  });

  it("mostra a falha das categorias e tenta de novo, em vez de uma lista vazia", async () => {
    let falhar = true;
    api.ler.mockImplementation((nome: string) => (falhar && nome === "categorias" ? { error: { message: "Falha nas categorias" } } : { data: dados[nome], error: null }));
    montar(<Admin />);
    await aba(/Categorias/);
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha nas categorias");
    falhar = false;
    fireEvent.click(botao("Tentar de novo"));
    expect(await screen.findByRole("switch", { name: "Ativa: Pintura" })).toBeInTheDocument();
  });

  it("mostra o carregamento das categorias", async () => {
    api.ler.mockImplementation((nome: string) => (nome === "categorias" ? new Promise(() => {}) : { data: dados[nome], error: null }));
    montar(<Admin />);
    await aba(/Categorias/);
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
  });

  it("cria a categoria nova com slug limpo, grupo e certificações, e limpa o formulário", async () => {
    montar(<Admin />);
    await aba(/Categorias/);
    const adicionar = botao("Adicionar");
    expect(adicionar).toBeDisabled();
    escrever("Nome", "  Gás encanado  ");
    escrever("Identificador (slug)", "Gás Encanado");
    expect(screen.getByLabelText("Identificador (slug)")).toHaveValue("g-s-encanado");
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Grupo" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "Produto" }));
    escrever("Certificações exigidas", " nr10, nr35 ,");
    expect(adicionar).toBeEnabled();
    fireEvent.click(adicionar);
    await waitFor(() => expect(api.escrever).toHaveBeenCalledWith("categorias", {
      tipo: "insert", valor: { nome: "Gás encanado", slug: "g-s-encanado", grupo: "produto", certificacoes: ["nr10", "nr35"] },
    }));
    await waitFor(() => expect(screen.getByLabelText("Nome")).toHaveValue(""));
    expect(screen.getByLabelText("Certificações exigidas")).toHaveValue("");
  });

  it.each([
    ["nome curto", "Gá", "gas"],
    ["slug curto", "Gás encanado", "ga"],
  ])("não deixa adicionar com %s", async (_n, nome, slug) => {
    montar(<Admin />);
    await aba(/Categorias/);
    escrever("Nome", nome);
    escrever("Identificador (slug)", slug);
    expect(botao("Adicionar")).toBeDisabled();
  });

  it("recusa certificação que não é um tipo de documento", async () => {
    montar(<Admin />);
    await aba(/Categorias/);
    escrever("Nome", "Gás encanado");
    escrever("Identificador (slug)", "gas-encanado");
    escrever("Certificações exigidas", "nr10, nr-35");
    expect(screen.getByText("Certificação desconhecida: nr-35. Use um dos tipos acima.")).toBeInTheDocument();
    expect(screen.getByLabelText("Certificações exigidas")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Certificações exigidas")).toHaveAccessibleDescription(/Certificação desconhecida: nr-35/);
    expect(botao("Adicionar")).toBeDisabled();
    escrever("Certificações exigidas", "nr10, nr35");
    expect(screen.queryByText(/Certificação desconhecida/)).not.toBeInTheDocument();
    expect(botao("Adicionar")).toBeEnabled();
  });

  it("recusa nomes que só existem no protótipo do objeto, como constructor (R19 da #83)", async () => {
    montar(<Admin />);
    await aba(/Categorias/);
    escrever("Nome", "Gás encanado");
    escrever("Identificador (slug)", "gas-encanado");
    escrever("Certificações exigidas", "constructor, toString");
    expect(screen.getByText("Certificação desconhecida: constructor, toString. Use um dos tipos acima.")).toBeInTheDocument();
    expect(botao("Adicionar")).toBeDisabled();
  });

  it("ligar outra categoria não apaga a categoria nova que se digitava", async () => {
    montar(<Admin />);
    await aba(/Categorias/);
    escrever("Nome", "Gás encanado");
    escrever("Identificador (slug)", "gas-encanado");
    fireEvent.click(screen.getByRole("switch", { name: "Ativa: Pintura" }));
    await waitFor(() => expect(leituras("categorias")).toBe(2));
    expect(screen.getByLabelText("Nome")).toHaveValue("Gás encanado");
    expect(screen.getByLabelText("Identificador (slug)")).toHaveValue("gas-encanado");
  });

  it("a falha ao criar avisa e mantém o formulário; trava enquanto cria", async () => {
    let falhar!: (r: Resposta) => void;
    api.escrever.mockReturnValue(new Promise<Resposta>((res) => { falhar = res; }));
    montar(<Admin />);
    await aba(/Categorias/);
    escrever("Nome", "Gás encanado");
    escrever("Identificador (slug)", "eletrica");
    fireEvent.click(botao("Adicionar"));
    await waitFor(() => expect(botao("Adicionar")).toBeDisabled());
    fireEvent.click(botao("Adicionar"));
    expect(api.escrever).toHaveBeenCalledTimes(1);
    falhar({ error: { message: "Já existe uma categoria com esse identificador" } });
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Já existe uma categoria com esse identificador"));
    expect(screen.getByLabelText("Nome")).toHaveValue("Gás encanado");
    expect(botao("Adicionar")).toBeEnabled();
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

describe("axe na administração", () => {
  vi.setConfig({ testTimeout: 30_000 });

  it("sem violações na fila de documentos", async () => {
    montar(<Admin />);
    await screen.findAllByRole("listitem");
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações nos fornecedores", async () => {
    montar(<Admin />);
    await aba(/Fornecedores/);
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações nas categorias, com a certificação desconhecida", async () => {
    montar(<Admin />);
    await aba(/Categorias/);
    escrever("Certificações exigidas", "nr-10");
    await screen.findByText(/Certificação desconhecida/);
    expect(await violacoes()).toEqual([]);
  });
});

/* Fim de admin.test.tsx */
