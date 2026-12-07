/*
 * perfil-fornecedor.test.tsx — o cadastro do fornecedor com a API simulada (#29): carregamento, erro com
 * "Tentar de novo", cadastro novo e edição (validação, dados enviados, falha), categorias e certificações
 * exigidas, documentos (envio, lista, abrir, remover e falhas) e axe com dados.
 * Não depende do Supabase publicado (#2).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import type { Categoria, Documento } from "@/lib/tipos";
import { fornecedor, montar, perfilFornecedor } from "./apoio";

const api = vi.hoisted(() => ({
  meuFornecedor: vi.fn(),
  meusDocumentos: vi.fn(),
  salvarFornecedor: vi.fn(),
  enviarDocumento: vi.fn(),
  removerDocumento: vi.fn(),
  linkDocumento: vi.fn(),
  listarCategorias: vi.fn(),
  buscarCep: vi.fn(),
  geocodificar: vi.fn(),
  toastErro: vi.fn(),
  toastOk: vi.fn(),
}));

vi.mock("@/features/fornecedores/api", async (original) => ({
  ...(await original<object>()),
  meuFornecedor: api.meuFornecedor,
  meusDocumentos: api.meusDocumentos,
  salvarFornecedor: api.salvarFornecedor,
  enviarDocumento: api.enviarDocumento,
  removerDocumento: api.removerDocumento,
  linkDocumento: api.linkDocumento,
}));
vi.mock("@/features/necessidades/api", async (original) => ({ ...(await original<object>()), listarCategorias: api.listarCategorias }));
vi.mock("@/lib/endereco", async (original) => ({ ...(await original<object>()), buscarCep: api.buscarCep, geocodificar: api.geocodificar }));
vi.mock("sonner", async (original) => {
  const real = await original<typeof import("sonner")>();
  return { ...real, toast: Object.assign(vi.fn(), real.toast, { error: api.toastErro, success: api.toastOk }) };
});

import PerfilFornecedor from "@/features/fornecedores/PerfilFornecedor";

/* Dados fictícios. */
const categorias: Categoria[] = [
  { id: "k1", slug: "eletrica", nome: "Elétrica predial", grupo: "servico", certificacoes: ["nr10"], ativo: true },
  { id: "k2", slug: "pintura", nome: "Pintura", grupo: "servico", certificacoes: [], ativo: true },
  { id: "k3", slug: "limpeza", nome: "Produtos de limpeza", grupo: "produto", certificacoes: [], ativo: true },
];
const doc = (id: string, tipo: Documento["tipo"], status: Documento["status"], extra: Partial<Documento> = {}): Documento => ({
  id, fornecedor_id: "f1", tipo, arquivo_path: `f1/${id}.pdf`, validade: null, status, observacao: null, created_at: "2026-11-20", ...extra,
});
const documentos = [
  doc("d1", "cnpj", "aprovado", { validade: "2027-06-30" }),
  doc("d2", "nr10", "em_analise"),
  doc("d3", "seguro", "recusado", { observacao: "Apólice vencida." }),
];

const abrir = (perfil = perfilFornecedor) => montar(<PerfilFornecedor />, { perfil });
const botao = (nome: string | RegExp) => screen.getByRole("button", { name: nome });
const escrever = (rotulo: string | RegExp, valor: string) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });

/* O Radix Select usa captura de ponteiro e scrollIntoView, que o jsdom não traz. */
const proto = Element.prototype as unknown as Record<string, unknown>;
const polyfills = ["hasPointerCapture", "releasePointerCapture", "scrollIntoView"].filter((k) => !proto[k]);
async function escolher(seletor: string, opcao: string) {
  fireEvent.keyDown(screen.getByRole("combobox", { name: seletor }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: opcao }));
}

const abrirOriginal = window.open;
beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  polyfills.forEach((k) => { proto[k] = () => false; });
  api.meuFornecedor.mockResolvedValue({ fornecedor, categorias: ["k2"] });
  api.meusDocumentos.mockResolvedValue(documentos);
  api.listarCategorias.mockResolvedValue(categorias);
  api.buscarCep.mockResolvedValue(null);
  api.geocodificar.mockResolvedValue(null);
});
afterEach(() => {
  polyfills.forEach((k) => { delete proto[k]; });
  window.open = abrirOriginal;
});

describe("cadastro do fornecedor", () => {
  it("mostra o carregamento", () => {
    api.meuFornecedor.mockReturnValue(new Promise(() => {}));
    abrir();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
  });

  it("mostra o erro do cadastro e tenta de novo", async () => {
    api.meuFornecedor.mockReset();
    api.meuFornecedor.mockRejectedValueOnce(new Error("Falha de rede")).mockResolvedValue({ fornecedor, categorias: [] });
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha de rede");
    fireEvent.click(botao("Tentar de novo"));
    expect(await screen.findByRole("heading", { level: 1, name: "Meu cadastro de fornecedor" })).toBeInTheDocument();
    expect(api.meuFornecedor).toHaveBeenCalledTimes(2);
  });

  it("cadastro novo: traz o e-mail da conta, valida e cria com os dados certos", async () => {
    api.meuFornecedor.mockResolvedValue({ fornecedor: null, categorias: [] });
    api.salvarFornecedor.mockResolvedValue("f9");
    abrir({ ...perfilFornecedor, telefone: "(19) 99999-0000" });
    expect(await screen.findByLabelText("E-mail comercial")).toHaveValue("teste@exemplo.com");
    expect(screen.getByLabelText("Telefone comercial")).toHaveValue("(19) 99999-0000");
    expect(screen.getByText("Depois de criar o cadastro, você envia os documentos aqui mesmo.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Documentos" })).not.toBeInTheDocument();
    expect(screen.queryByText("Verificado")).not.toBeInTheDocument();
    const criar = botao("Criar cadastro");
    expect(criar).toBeDisabled();

    escrever("Razão social ou nome", "Lima Elétrica");
    escrever("CNPJ ou CPF", "12345678901");
    fireEvent.blur(screen.getByLabelText("CNPJ ou CPF"));
    expect(screen.getByLabelText("CNPJ ou CPF")).toHaveValue("123.456.789-01");
    escrever("CEP", "13010-000");
    escrever("Cidade", "Campinas");
    escrever(/^UF/, "SP");
    expect(criar).toBeDisabled(); // falta a categoria
    fireEvent.click(screen.getByRole("checkbox", { name: "Elétrica predial" }));
    expect(screen.getByRole("heading", { name: "Categorias atendidas (1)" })).toBeInTheDocument();
    expect(criar).toBeEnabled();
    fireEvent.click(criar);

    await waitFor(() => expect(api.salvarFornecedor).toHaveBeenCalledTimes(1));
    expect(api.salvarFornecedor.mock.calls[0][0]).toMatchObject({
      razao_social: "Lima Elétrica", documento: "12345678901", tipo: "servico", raio_km: 30, ativo: true,
      email_contato: "teste@exemplo.com", telefone: "(19) 99999-0000", cep: "13010-000", cidade: "Campinas", uf: "SP", categorias: ["k1"],
    });
    await waitFor(() => expect(api.toastOk).toHaveBeenCalledWith("Cadastro salvo"));
  });

  it.each([
    ["razão social curta", "Li", "12345678901"],
    ["documento com 12 dígitos", "Lima Elétrica", "123456789012"],
    ["documento com 10 dígitos", "Lima Elétrica", "1234567890"],
  ])("não deixa criar com %s", async (_nome, razao, documento) => {
    api.meuFornecedor.mockResolvedValue({ fornecedor: null, categorias: [] });
    abrir();
    await screen.findByLabelText("CEP");
    escrever("Razão social ou nome", razao);
    escrever("CNPJ ou CPF", documento);
    escrever("CEP", "13010-000");
    escrever("Cidade", "Campinas");
    escrever(/^UF/, "SP");
    fireEvent.click(screen.getByRole("checkbox", { name: "Pintura" }));
    expect(botao("Criar cadastro")).toBeDisabled();
  });

  it("não deixa criar sem a UF do endereço", async () => {
    api.meuFornecedor.mockResolvedValue({ fornecedor: null, categorias: [] });
    abrir();
    await screen.findByLabelText("CEP");
    escrever("Razão social ou nome", "Lima Elétrica");
    escrever("CNPJ ou CPF", "12345678901");
    escrever("CEP", "13010-000");
    escrever("Cidade", "Campinas");
    fireEvent.click(screen.getByRole("checkbox", { name: "Pintura" }));
    expect(botao("Criar cadastro")).toBeDisabled();
    escrever(/^UF/, "SP");
    expect(botao("Criar cadastro")).toBeEnabled();
  });

  it("aceita CNPJ com 14 dígitos e desmarca a categoria", async () => {
    api.meuFornecedor.mockResolvedValue({ fornecedor: null, categorias: [] });
    abrir();
    await screen.findByLabelText("CEP");
    escrever("Razão social ou nome", "Lima Elétrica");
    escrever("CNPJ ou CPF", "12.345.678/0001-90");
    escrever("CEP", "13010-000");
    escrever("Cidade", "Campinas");
    escrever(/^UF/, "SP");
    const pintura = screen.getByRole("checkbox", { name: "Pintura" });
    fireEvent.click(pintura);
    expect(botao("Criar cadastro")).toBeEnabled();
    fireEvent.click(pintura);
    expect(botao("Criar cadastro")).toBeDisabled();
  });

  it("edição: preenche com o cadastro e salva o tipo, o raio e a pausa", async () => {
    api.salvarFornecedor.mockResolvedValue("f1");
    abrir();
    expect(await screen.findByLabelText("Razão social ou nome")).toHaveValue("Lima Serviços Ltda");
    expect(screen.getByLabelText("CNPJ ou CPF")).toHaveValue("00.000.000/0000-00");
    expect(screen.getByLabelText("Cidade")).toHaveValue("Campinas");
    expect(screen.getByText("Verificado")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Pintura" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Elétrica predial" })).not.toBeChecked();

    await escolher("Oferece", "Serviços e produtos");
    fireEvent.change(screen.getByLabelText(/Raio de atendimento/), { target: { value: "50" } });
    expect(screen.getByText("50 km")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("switch", { name: "Recebendo oportunidades" }));
    fireEvent.click(botao("Salvar alterações"));

    await waitFor(() => expect(api.salvarFornecedor).toHaveBeenCalledTimes(1));
    expect(api.salvarFornecedor.mock.calls[0][0]).toMatchObject({
      razao_social: "Lima Serviços Ltda", documento: "00000000000000", tipo: "ambos", raio_km: 50, ativo: false, categorias: ["k2"],
    });
    // Sem coordenadas, segue null (o banco grava NULL); 0 poria a base no oceano e o raio não acharia lista (R19 da #82).
    expect(api.salvarFornecedor.mock.calls[0][0].latitude).toBeNull();
    expect(api.salvarFornecedor.mock.calls[0][0].longitude).toBeNull();
  });

  it("mostra quem ainda aguarda a verificação", async () => {
    api.meuFornecedor.mockResolvedValue({ fornecedor: { ...fornecedor, verificado: false }, categorias: [] });
    abrir();
    expect(await screen.findByText("Aguardando verificação")).toBeInTheDocument();
    expect(screen.queryByText("Verificado")).not.toBeInTheDocument();
  });

  it("falha ao salvar avisa e trava o botão enquanto salva", async () => {
    let falhar!: (e: Error) => void;
    api.salvarFornecedor.mockReturnValue(new Promise((_, rej) => { falhar = rej; }));
    abrir();
    await screen.findByLabelText("Razão social ou nome");
    fireEvent.click(botao("Salvar alterações"));
    expect(await screen.findByRole("button", { name: "Salvando…" })).toBeDisabled();
    falhar(new Error("CNPJ já cadastrado"));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("CNPJ já cadastrado"));
    expect(botao("Salvar alterações")).toBeEnabled();
  });
});

describe("certificações exigidas", () => {
  it("avisa a certificação que falta aprovar", async () => {
    api.meuFornecedor.mockResolvedValue({ fornecedor, categorias: ["k1"] });
    abrir();
    expect(await screen.findByText(/Suas categorias exigem/)).toHaveTextContent("NR-10 (elétrica)");
  });

  it("não avisa quando o documento já foi aprovado", async () => {
    api.meuFornecedor.mockResolvedValue({ fornecedor, categorias: ["k1"] });
    api.meusDocumentos.mockResolvedValue([doc("d2", "nr10", "aprovado")]);
    abrir();
    await screen.findByText("NR-10 (elétrica)");
    expect(screen.queryByText(/Suas categorias exigem/)).not.toBeInTheDocument();
  });

  it("só cobra a certificação das categorias escolhidas (R19 da #82)", async () => {
    api.meusDocumentos.mockResolvedValue([]);
    abrir();
    await screen.findByText("Nenhum documento enviado ainda.");
    expect(screen.getByRole("checkbox", { name: "Pintura" })).toBeChecked();
    expect(screen.queryByText(/Suas categorias exigem/)).not.toBeInTheDocument();
  });

  it("não acusa falta enquanto os documentos carregam (R19 da #82)", async () => {
    api.meuFornecedor.mockResolvedValue({ fornecedor, categorias: ["k1"] });
    api.meusDocumentos.mockReturnValue(new Promise(() => {}));
    abrir();
    await screen.findByRole("heading", { level: 2, name: "Documentos" });
    expect(screen.getAllByRole("status").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Suas categorias exigem/)).not.toBeInTheDocument();
  });

  it("não acusa falta quando os documentos falharam", async () => {
    api.meuFornecedor.mockResolvedValue({ fornecedor, categorias: ["k1"] });
    api.meusDocumentos.mockRejectedValue(new Error("Falha nos documentos"));
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha nos documentos");
    expect(screen.queryByText(/Suas categorias exigem/)).not.toBeInTheDocument();
  });
});

describe("documentos", () => {
  const arquivo = new File(["%PDF"], "cartao cnpj.pdf", { type: "application/pdf" });
  const campoArquivo = () => screen.getByLabelText("Arquivo") as HTMLInputElement;

  it("lista os documentos com situação, validade e observação; só remove os em análise", async () => {
    abrir();
    const itens = await screen.findAllByRole("listitem");
    expect(itens).toHaveLength(3);
    expect(itens[0]).toHaveTextContent("Cartão CNPJ");
    expect(itens[0]).toHaveTextContent("Aprovado");
    expect(itens[0]).toHaveTextContent("válido até 30/06/2027");
    expect(itens[1]).toHaveTextContent("Em análise");
    expect(itens[2]).toHaveTextContent("Recusado");
    expect(itens[2]).toHaveTextContent("Apólice vencida.");
    expect(within(itens[0]).queryByRole("button", { name: "Remover documento" })).not.toBeInTheDocument();
    expect(within(itens[1]).getByRole("button", { name: "Remover documento" })).toBeInTheDocument();
    expect(within(itens[2]).queryByRole("button", { name: "Remover documento" })).not.toBeInTheDocument();
  });

  it("diz quando ainda não há documentos", async () => {
    api.meusDocumentos.mockResolvedValue([]);
    abrir();
    expect(await screen.findByText("Nenhum documento enviado ainda.")).toBeInTheDocument();
  });

  it("envia o documento com tipo e validade e limpa o campo de arquivo", async () => {
    api.enviarDocumento.mockResolvedValue(undefined);
    abrir();
    await screen.findByText("Cartão CNPJ", { selector: "p" });
    expect(botao("Enviar documento")).toBeDisabled();
    await escolher("Tipo de documento", "NR-10 (elétrica)");
    escrever("Validade (se houver)", "2027-01-31");
    fireEvent.change(campoArquivo(), { target: { files: [arquivo] } });
    fireEvent.click(botao("Enviar documento"));

    await waitFor(() => expect(api.enviarDocumento).toHaveBeenCalledWith("f1", "nr10", arquivo, "2027-01-31"));
    await waitFor(() => expect(api.toastOk).toHaveBeenCalledWith("Documento enviado para análise"));
    expect(campoArquivo().files?.length ?? 0).toBe(0);
    expect(screen.getByLabelText("Validade (se houver)")).toHaveValue("");
    expect(botao("Enviar documento")).toBeDisabled();
    await waitFor(() => expect(api.meusDocumentos).toHaveBeenCalledTimes(2));
  });

  it("sem validade, envia null, e trava o botão enquanto envia", async () => {
    let concluir!: () => void;
    api.enviarDocumento.mockReturnValue(new Promise<void>((res) => { concluir = res; }));
    abrir();
    await screen.findByText("Cartão CNPJ", { selector: "p" });
    fireEvent.change(campoArquivo(), { target: { files: [arquivo] } });
    fireEvent.click(botao("Enviar documento"));
    const enviando = await screen.findByRole("button", { name: "Enviando…" });
    expect(enviando).toBeDisabled();
    fireEvent.click(enviando);
    expect(api.enviarDocumento).toHaveBeenCalledTimes(1);
    expect(api.enviarDocumento).toHaveBeenCalledWith("f1", "cnpj", arquivo, null);
    concluir();
    await waitFor(() => expect(api.toastOk).toHaveBeenCalledWith("Documento enviado para análise"));
  });

  it("falha no envio avisa e mantém o arquivo escolhido", async () => {
    api.enviarDocumento.mockRejectedValue(new Error("O arquivo passa de 10 MB."));
    abrir();
    await screen.findByText("Cartão CNPJ", { selector: "p" });
    fireEvent.change(campoArquivo(), { target: { files: [arquivo] } });
    fireEvent.click(botao("Enviar documento"));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("O arquivo passa de 10 MB."));
    expect(botao("Enviar documento")).toBeEnabled();
    expect(campoArquivo().files?.[0]).toBe(arquivo);
  });

  it("abre o arquivo num link temporário e avisa a falha", async () => {
    const abrirJanela = vi.fn();
    window.open = abrirJanela as unknown as typeof window.open;
    api.linkDocumento.mockResolvedValueOnce("https://exemplo.test/d1").mockRejectedValueOnce(new Error("Link expirado"));
    abrir();
    const itens = await screen.findAllByRole("listitem");
    fireEvent.click(within(itens[0]).getByRole("button", { name: "Abrir arquivo" }));
    await waitFor(() => expect(abrirJanela).toHaveBeenCalledWith("https://exemplo.test/d1", "_blank", "noopener"));
    expect(api.linkDocumento).toHaveBeenCalledWith("f1/d1.pdf");
    fireEvent.click(within(itens[1]).getByRole("button", { name: "Abrir arquivo" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Link expirado"));
    expect(abrirJanela).toHaveBeenCalledTimes(1);
  });

  it("remove o documento em análise uma vez só, mesmo com dois cliques", async () => {
    let concluir!: () => void;
    api.removerDocumento.mockReturnValue(new Promise<void>((res) => { concluir = res; }));
    abrir();
    const itens = await screen.findAllByRole("listitem");
    const remover = within(itens[1]).getByRole("button", { name: "Remover documento" });
    fireEvent.click(remover);
    await waitFor(() => expect(remover).toBeDisabled());
    fireEvent.click(remover);
    expect(api.removerDocumento).toHaveBeenCalledTimes(1);
    expect(api.removerDocumento.mock.calls[0][0]).toEqual(documentos[1]);
    concluir();
    await waitFor(() => expect(api.toastOk).toHaveBeenCalledWith("Documento removido"));
    await waitFor(() => expect(api.meusDocumentos).toHaveBeenCalledTimes(2));
  });

  it("falha ao remover avisa", async () => {
    api.removerDocumento.mockRejectedValue(new Error("Sem permissão"));
    abrir();
    const itens = await screen.findAllByRole("listitem");
    fireEvent.click(within(itens[1]).getByRole("button", { name: "Remover documento" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Sem permissão"));
    expect(api.toastOk).not.toHaveBeenCalled();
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

describe("axe no cadastro do fornecedor", () => {
  vi.setConfig({ testTimeout: 30_000 });

  it("sem violações no cadastro novo", async () => {
    api.meuFornecedor.mockResolvedValue({ fornecedor: null, categorias: [] });
    abrir();
    await screen.findByText("Depois de criar o cadastro, você envia os documentos aqui mesmo.");
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações na edição, com documentos e certificação faltando", async () => {
    api.meuFornecedor.mockResolvedValue({ fornecedor, categorias: ["k1"] });
    abrir();
    await screen.findByText(/Suas categorias exigem/);
    await screen.findAllByRole("listitem");
    expect(await violacoes()).toEqual([]);
  });
});

/* Fim de perfil-fornecedor.test.tsx */
