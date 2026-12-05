/*
 * detalhe-lista.test.tsx — a tela de detalhe da lista com a API simulada (#29): carregamento, erro com
 * "Tentar de novo", lista inexistente, falha dos condomínios, da contratação e da contagem de compatíveis, ações por papel,
 * falha de publicar e de cancelar e axe com dados. O comparativo tem tela própria na #29 e entra aqui
 * só como marcador. Não depende do Supabase publicado (#2).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { Route, Routes } from "react-router-dom";
import type { ItemLista, Lista } from "@/lib/tipos";
import { condominio, montar, perfilGestor } from "./apoio";

const api = vi.hoisted(() => ({
  buscarLista: vi.fn(),
  contarCompativeis: vi.fn(),
  listarCategorias: vi.fn(),
  publicarLista: vi.fn(),
  cancelarLista: vi.fn(),
  meusCondominios: vi.fn(),
  contratacao: vi.fn(),
  cadeia: vi.fn(),
  toastErro: vi.fn(),
}));

vi.mock("@/features/necessidades/api", async (original) => ({
  ...(await original<object>()),
  buscarLista: api.buscarLista,
  contarCompativeis: api.contarCompativeis,
  listarCategorias: api.listarCategorias,
  publicarLista: api.publicarLista,
  cancelarLista: api.cancelarLista,
}));
vi.mock("@/features/organizacoes/api", async (original) => ({ ...(await original<object>()), meusCondominios: api.meusCondominios }));
/* A contratação ativa da lista vem direto do cliente: from().select().eq().not().maybeSingle().
 * Cada elo fica registrado em api.cadeia, para o teste conferir a tabela e os filtros. */
vi.mock("@/lib/supabase", async (original) => ({
  ...(await original<object>()),
  supabase: {
    from: (tabela: string) => {
      api.cadeia("from", tabela);
      return {
        select: (colunas: string) => {
          api.cadeia("select", colunas);
          return {
            eq: (coluna: string, valor: string) => {
              api.cadeia("eq", coluna, valor);
              return {
                not: (campo: string, op: string, valores: string) => {
                  api.cadeia("not", campo, op, valores);
                  return { maybeSingle: api.contratacao };
                },
              };
            },
          };
        },
      };
    },
  },
}));
vi.mock("@/features/propostas/Comparativo", () => ({ ComparativoLista: () => <p>Comparativo da lista</p> }));
vi.mock("sonner", async (original) => {
  const real = await original<typeof import("sonner")>();
  return { ...real, toast: Object.assign(vi.fn(), real.toast, { error: api.toastErro, success: vi.fn() }) };
});

import ListaDetalhe from "@/features/necessidades/ListaDetalhe";

/* Dados fictícios. A lista é das áreas comuns do condomínio c1, criada por outra pessoa. */
const rascunho: Lista = {
  id: "l1", condominio_id: "c1", criado_por: "u9", escopo: "condominio", unidade: null, titulo: "Manutenção elétrica",
  descricao: "Troca de lâmpadas do hall", status: "rascunho", prazo_propostas: null, data_desejada: null, fotos: [],
  publicada_em: null, created_at: "2026-11-01",
};
const aberta: Lista = { ...rascunho, status: "aberta", publicada_em: "2026-11-02" };
const itens: ItemLista[] = [
  { id: "i1", lista_id: "l1", categoria_id: "k1", descricao: "Lâmpada LED", quantidade: 10, unidade_medida: "un", recorrencia: "unica" },
];

function abrir(id = "l1") {
  return montar(
    <Routes>
      <Route path="/listas" element={<p>Página das listas</p>} />
      <Route path="/listas/:id" element={<ListaDetalhe />} />
    </Routes>,
    { rota: `/listas/${id}`, perfil: perfilGestor },
  );
}

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  api.meusCondominios.mockResolvedValue([condominio]);
  api.listarCategorias.mockResolvedValue([{ id: "k1", nome: "Elétrica" }]);
  api.contarCompativeis.mockResolvedValue(4);
  api.contratacao.mockResolvedValue({ data: null, error: null });
});

describe("detalhe da lista", () => {
  it("mostra o carregamento", () => {
    api.buscarLista.mockReturnValue(new Promise(() => {}));
    abrir();
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
  });

  it("mostra o erro e tenta de novo", async () => {
    api.buscarLista.mockRejectedValueOnce(new Error("Falha de rede")).mockResolvedValue({ lista: rascunho, itens });
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Falha de rede");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Manutenção elétrica" })).toBeInTheDocument();
    expect(api.buscarLista).toHaveBeenCalledTimes(2);
    expect(api.buscarLista).toHaveBeenLastCalledWith("l1");
  });

  it("avisa quando a lista não existe ou não é acessível", async () => {
    api.buscarLista.mockRejectedValue(new Error("Lista não encontrada ou sem acesso"));
    abrir("outra");
    expect(await screen.findByRole("alert")).toHaveTextContent("Lista não encontrada ou sem acesso");
    expect(screen.queryByRole("button", { name: /Publicar/ })).not.toBeInTheDocument();
  });

  it("mostra a falha dos condomínios e tenta a mesma consulta de novo, em vez de esconder as ações", async () => {
    api.buscarLista.mockResolvedValue({ lista: rascunho, itens });
    api.meusCondominios.mockReset();
    api.meusCondominios.mockRejectedValueOnce(new Error("Sem conexão com o servidor")).mockResolvedValue([condominio]);
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Sem conexão com o servidor");
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("button", { name: /Publicar/ })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(api.meusCondominios).toHaveBeenCalledTimes(2);
    expect(api.buscarLista).toHaveBeenCalledTimes(1);
  });

  it("mostra o nome da categoria e as ações do síndico no rascunho", async () => {
    api.buscarLista.mockResolvedValue({ lista: rascunho, itens });
    abrir();
    expect(await screen.findByText("Elétrica")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar" })).toHaveAttribute("href", "/listas/l1/editar");
    expect(screen.getByRole("button", { name: /Publicar/ })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Cancelar/ })).toBeInTheDocument();
    expect(api.contarCompativeis).not.toHaveBeenCalled();
  });

  it("um morador que não criou a lista não vê editar, publicar nem cancelar", async () => {
    api.buscarLista.mockResolvedValue({ lista: rascunho, itens });
    api.meusCondominios.mockResolvedValue([{ ...condominio, papel: "morador" }]);
    abrir();
    expect(await screen.findByText("Elétrica")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Editar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Publicar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cancelar/ })).not.toBeInTheDocument();
  });

  it("avisa quando publicar falha", async () => {
    api.buscarLista.mockResolvedValue({ lista: rascunho, itens });
    api.publicarLista.mockRejectedValue(new Error("A lista precisa de itens"));
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: /Publicar/ }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("A lista precisa de itens"));
    expect(api.publicarLista).toHaveBeenCalledWith("l1");
  });

  it("avisa quando cancelar falha e fica na lista", async () => {
    api.buscarLista.mockResolvedValue({ lista: aberta, itens });
    api.cancelarLista.mockRejectedValue(new Error("Esta lista não pode mais ser cancelada"));
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: /Cancelar/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar lista" }));
    await waitFor(() => expect(api.toastErro).toHaveBeenCalledWith("Esta lista não pode mais ser cancelada"));
    expect(api.cancelarLista).toHaveBeenCalledWith("l1");
    expect(screen.queryByText("Página das listas")).not.toBeInTheDocument();
  });

  it("na lista publicada, mostra os compatíveis, a contratação e o comparativo", async () => {
    api.buscarLista.mockResolvedValue({ lista: aberta, itens });
    api.contratacao.mockResolvedValue({ data: { id: "k1", status: "aprovada" }, error: null });
    abrir();
    expect(await screen.findByText("4 fornecedor(es) compatível(is) com esta lista.")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Contratação/ })).toHaveAttribute("href", "/contratacoes/k1");
    expect(screen.getByText("Comparativo da lista")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Publicar/ })).not.toBeInTheDocument();
    expect(api.cadeia).toHaveBeenCalledWith("from", "contratacoes");
    expect(api.cadeia).toHaveBeenCalledWith("eq", "lista_id", "l1");
    expect(api.cadeia).toHaveBeenCalledWith("not", "status", "in", "(recusada,cancelada)");
  });

  it("avisa quando a consulta da contratação falha e tenta de novo, em vez de esconder o atalho", async () => {
    api.buscarLista.mockResolvedValue({ lista: aberta, itens });
    api.contratacao.mockResolvedValueOnce({ data: null, error: { message: "permission denied" } })
      .mockResolvedValue({ data: { id: "k1", status: "aprovada" }, error: null });
    abrir();
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível ver a contratação desta lista.");
    expect(screen.queryByRole("link", { name: /Contratação/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("link", { name: /Contratação/ })).toHaveAttribute("href", "/contratacoes/k1");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(api.contratacao).toHaveBeenCalledTimes(2);
  });

  it("avisa quando a contagem de compatíveis falha, em vez de ficar em reticências", async () => {
    api.buscarLista.mockResolvedValue({ lista: aberta, itens });
    api.contarCompativeis.mockRejectedValue(new Error("Falha na contagem"));
    abrir();
    expect(await screen.findByText("Não foi possível contar os fornecedores compatíveis.")).toBeInTheDocument();
    expect(screen.queryByText(/…/)).not.toBeInTheDocument();
  });

  it("enquanto conta os compatíveis, mostra reticências e não o aviso de falha", async () => {
    api.buscarLista.mockResolvedValue({ lista: aberta, itens });
    api.contarCompativeis.mockReturnValue(new Promise(() => {}));
    abrir();
    expect(await screen.findByText("… fornecedor(es) compatível(is) com esta lista.")).toBeInTheDocument();
    expect(screen.queryByText("Não foi possível contar os fornecedores compatíveis.")).not.toBeInTheDocument();
  });
});

/* As regras de quem faz o quê na lista, uma por papel. O usuário dos testes é o u1 (perfilGestor). */
describe("detalhe da lista: papéis", () => {
  const unidade: Lista = { ...rascunho, escopo: "unidade", unidade: "Bloco A, 101" };

  it("na lista de unidade, o autor publica, mesmo sendo morador", async () => {
    api.buscarLista.mockResolvedValue({ lista: { ...unidade, criado_por: "u1" }, itens });
    api.meusCondominios.mockResolvedValue([{ ...condominio, papel: "morador" }]);
    abrir();
    expect(await screen.findByRole("button", { name: /Publicar/ })).toBeInTheDocument();
  });

  it("na lista de unidade de outra pessoa, o síndico não publica nem edita", async () => {
    api.buscarLista.mockResolvedValue({ lista: unidade, itens });
    abrir();
    expect(await screen.findByText("Elétrica")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Publicar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Editar" })).not.toBeInTheDocument();
  });

  it("o conselheiro vê os compatíveis e o comparativo da lista publicada, sem gerir", async () => {
    api.buscarLista.mockResolvedValue({ lista: aberta, itens });
    api.meusCondominios.mockResolvedValue([{ ...condominio, papel: "conselheiro" }]);
    abrir();
    expect(await screen.findByText("4 fornecedor(es) compatível(is) com esta lista.")).toBeInTheDocument();
    expect(screen.getByText("Comparativo da lista")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cancelar/ })).not.toBeInTheDocument();
  });

  it("o morador que sugeriu edita a própria sugestão e lê que o síndico decide", async () => {
    api.buscarLista.mockResolvedValue({ lista: { ...rascunho, status: "sugestao", criado_por: "u1" }, itens });
    api.meusCondominios.mockResolvedValue([{ ...condominio, papel: "morador" }]);
    abrir();
    expect(await screen.findByText("Sugestão enviada. O síndico revisa e decide se publica.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Publicar/ })).not.toBeInTheDocument();
  });

  it("o síndico lê que a sugestão é de um morador e pode publicar", async () => {
    api.buscarLista.mockResolvedValue({ lista: { ...rascunho, status: "sugestao" }, itens });
    abrir();
    expect(await screen.findByText("Sugestão de um morador: revise, edite se precisar e publique.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Publicar/ })).toBeInTheDocument();
  });

  it("a administradora gere a lista do condomínio como o síndico", async () => {
    api.buscarLista.mockResolvedValue({ lista: rascunho, itens });
    api.meusCondominios.mockResolvedValue([{ ...condominio, papel: "administradora" }]);
    abrir();
    expect(await screen.findByRole("button", { name: /Publicar/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Editar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Cancelar/ })).toBeInTheDocument();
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

describe("axe no detalhe da lista", () => {
  vi.setConfig({ testTimeout: 30_000 });

  it("sem violações no rascunho, com as ações do síndico", async () => {
    api.buscarLista.mockResolvedValue({ lista: rascunho, itens });
    abrir();
    await screen.findByRole("button", { name: /Publicar/ });
    expect(screen.getByRole("heading", { level: 2, name: "Itens (1)" })).toBeInTheDocument();
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações na lista publicada, com a contratação", async () => {
    api.buscarLista.mockResolvedValue({ lista: aberta, itens });
    api.contratacao.mockResolvedValue({ data: { id: "k1", status: "aprovada" }, error: null });
    abrir();
    await screen.findByRole("link", { name: /Contratação/ });
    expect(screen.getByRole("heading", { level: 2, name: "Prazos" })).toBeInTheDocument();
    expect(await violacoes()).toEqual([]);
  });

  it("sem violações com a confirmação de cancelar aberta", async () => {
    api.buscarLista.mockResolvedValue({ lista: aberta, itens });
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: /Cancelar/ }));
    await screen.findByRole("alertdialog", { name: "Cancelar esta lista?" });
    expect(await violacoes()).toEqual([]);
  });
});

/* Fim de detalhe-lista.test.tsx */
