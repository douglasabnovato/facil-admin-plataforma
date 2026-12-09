/*
 * contraste-logado.spec.ts — contraste de cor das telas logadas no navegador (#28). O jsdom não calcula cores, por isso
 * o acessibilidade.test.tsx deixa a regra color-contrast desligada; aqui ela roda no Chromium, que pinta a tela de verdade.
 * Sem Supabase real (#2): a sessão é fictícia (no localStorage, onde o supabase-js a guarda) e as chamadas ao
 * supabase-e2e.invalid são respondidas com os mesmos dados fictícios de src/test/apoio.tsx.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";

const perfilGestor = { user_id: "u1", nome: "Ana Souza", telefone: null, tipo: "gestor", is_admin: false };
const perfilFornecedor = { ...perfilGestor, nome: "Bruno Lima", tipo: "fornecedor" };

const condominio = {
  id: "c1", nome: "Residencial Ipês", cidade: "Campinas", uf: "SP", papel: "sindico", status: "ativo", unidade: "Bloco A, 101",
  codigo_convite: "ABCD1234", min_propostas: 3, limite_conselho: 5000, membros_pendentes: 1,
};
const fornecedor = {
  id: "f1", user_id: "u1", razao_social: "Lima Serviços Ltda", nome_fantasia: "Lima Serviços", documento: "00000000000000",
  tipo: "servico", descricao: null, telefone: null, email_contato: null, cep: "13000000", bairro: "Centro", cidade: "Campinas",
  uf: "SP", latitude: null, longitude: null, raio_km: 20, verificado: true, ativo: true,
};
const lista = {
  id: "l1", condominio_id: "c1", condominio: "Residencial Ipês", titulo: "Manutenção elétrica", escopo: "condominio",
  unidade: null, status: "aberta", prazo_propostas: "2026-12-01", itens: 2, propostas: 1, min_propostas: 3,
  eh_autor: true, created_at: "2026-11-01",
};
const oportunidade = {
  lista_id: "l1", titulo: "Manutenção elétrica", bairro: "Cambuí", cidade: "Campinas", uf: "SP", escopo: "condominio",
  prazo_propostas: "2026-12-01", data_desejada: null, itens: 2, categorias: ["Elétrica"], score: 82,
  motivos: ["Atende a categoria Elétrica", "A 4 km da sua base"], cobertura: 1, distancia_km: 4, status_match: "sugerido",
  minha_proposta: null, publicada_em: "2026-11-02",
};
const contratacao = {
  id: "k1", lista_id: "l1", titulo: "Manutenção elétrica", condominio: "Residencial Ipês", fornecedor: "Lima Serviços",
  valor_total: 6200, status: "aguardando_aprovacao", exige_conselho: true, votos_sim: 1, votos_nao: 0, conselheiros: 3,
  meu_voto: null, lado: "contratante", pode_votar: true, pode_gerir: true, ja_avaliei: false, created_at: "2026-11-05",
};
const proposta = {
  id: "p1", lista_id: "l1", titulo: "Manutenção elétrica", bairro: "Cambuí", cidade: "Campinas", uf: "SP", status: "escolhida",
  valor_total: 3200, prazo_execucao_dias: 5, validade: "2026-12-10", status_lista: "contratada", contratacao_id: "k1",
  status_contratacao: "aguardando_aprovacao", updated_at: "2026-11-05",
};
const notificacao = {
  id: "n1", tipo: "proposta", titulo: "Nova proposta em Manutenção elétrica", link: "/listas/l1", lida: false, created_at: "2026-11-05T10:00:00Z",
};
const painel = {
  contratante: { condominios: 1, listas_abertas: 1, sugestoes: 0, propostas_30d: 2, aprovacoes_pendentes: 1, em_andamento: 0, membros_pendentes: 1 },
  fornecedor: null,
  nao_lidas: 1,
};

/* Respostas das funções do banco (POST /rest/v1/rpc/<nome>). */
const rpcs: Record<string, unknown> = {
  painel,
  meus_condominios: [condominio, { ...condominio, id: "c2", nome: "Edifício Aroeira", status: "pendente" }],
  minhas_listas: [lista, { ...lista, id: "l2", titulo: "Limpeza da caixa d'água", status: "contratada" }],
  oportunidades: [oportunidade, { ...oportunidade, lista_id: "l3", titulo: "Pintura da fachada", minha_proposta: "enviada" }],
  minhas_contratacoes: [contratacao, { ...contratacao, id: "k2", status: "concluida", pode_votar: false }],
  minhas_propostas: [proposta],
};

/* Respostas das tabelas lidas direto (GET /rest/v1/<tabela>); no maybeSingle, volta a primeira linha. */
const tabelas: Record<string, unknown[]> = {
  fornecedores: [fornecedor],
  administradoras: [{ id: "a1", nome: "Adm Central" }],
  notificacoes: [notificacao, { ...notificacao, id: "n2", lida: true, titulo: "Contratação aprovada" }],
  /* Cadastro do fornecedor, como em src/test/perfil-fornecedor.test.tsx: os 3 selos de documento (aprovado, em análise e recusado) */
  categorias: [
    { id: "k1", slug: "eletrica", nome: "Elétrica predial", grupo: "servico", certificacoes: ["nr10"], ativo: true },
    { id: "k2", slug: "pintura", nome: "Pintura", grupo: "servico", certificacoes: [], ativo: true },
    { id: "k3", slug: "limpeza", nome: "Produtos de limpeza", grupo: "produto", certificacoes: [], ativo: true },
  ],
  fornecedor_categorias: [{ categoria_id: "k1" }, { categoria_id: "k2" }],
  documentos: [
    { id: "d1", fornecedor_id: "f1", tipo: "cnpj", arquivo_path: "f1/d1.pdf", validade: "2027-06-30", status: "aprovado", observacao: null, created_at: "2026-11-20" },
    { id: "d2", fornecedor_id: "f1", tipo: "nr10", arquivo_path: "f1/d2.pdf", validade: null, status: "em_analise", observacao: null, created_at: "2026-11-20" },
    { id: "d3", fornecedor_id: "f1", tipo: "seguro", arquivo_path: "f1/d3.pdf", validade: null, status: "recusado", observacao: "Apólice vencida.", created_at: "2026-11-20" },
  ],
};

/* Troca de resposta de uma função num caso: um valor, ou "erro" para uma falha 500 do banco. */
type Troca = Record<string, unknown>;

/* Token no formato JWT, só para o supabase-js aceitar a sessão guardada; nenhum servidor o confere. */
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const expira = Math.floor(Date.now() / 1000) + 3600;
const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: "u1", role: "authenticated", exp: expira })}.assinatura-ficticia`;
const usuario = { id: "u1", aud: "authenticated", role: "authenticated", email: "teste@exemplo.com", app_metadata: {}, user_metadata: {}, created_at: "2026-11-01T00:00:00Z" };
const sessao = { access_token: token, refresh_token: "renovacao-ficticia", token_type: "bearer", expires_in: 3600, expires_at: expira, user: usuario };

/* Responde o Supabase fictício; o que não tem dado próprio volta vazio e fica anotado em `semDado`. */
async function simularSupabase(page: Page, perfil: object, semDado: string[], troca: Troca = {}) {
  await page.addInitScript((s) => localStorage.setItem("sb-supabase-e2e-auth-token", s), JSON.stringify(sessao));
  await page.route(/fonts\.(googleapis|gstatic)\.com|gc\.zgo\.at|goatcounter\.com/, (rota) => rota.abort());
  await page.route(/supabase-e2e\.invalid/, async (rota: Route) => {
    const req = rota.request();
    const url = new URL(req.url());
    const umObjeto = (req.headers()["accept"] ?? "").includes("vnd.pgrst.object");
    /* Origem cruzada: sem expor o content-range, o navegador o esconde e a contagem de não lidas some */
    const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "content-range" };
    const json = (corpo: unknown, headers: Record<string, string> = {}) =>
      rota.fulfill({ status: 200, contentType: "application/json", headers: { ...cors, ...headers }, body: JSON.stringify(corpo) });
    if (url.pathname === "/auth/v1/user") return json(usuario);
    if (url.pathname === "/rest/v1/perfis") return json(umObjeto ? perfil : [perfil]);
    if (url.pathname === "/rest/v1/notificacoes" && req.method() === "HEAD") return rota.fulfill({ status: 200, headers: { "content-range": "*/3", ...cors }, body: "" });
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1];
    if (rpc && troca[rpc] === "erro")
      return rota.fulfill({ status: 500, contentType: "application/json", headers: cors, body: JSON.stringify({ message: "Falha simulada do banco" }) });
    if (rpc && rpc in troca) return json(troca[rpc]);
    if (rpc && rpc in rpcs) return json(rpcs[rpc]);
    const tabela = !rpc && url.pathname.startsWith("/rest/v1/") ? url.pathname.slice("/rest/v1/".length) : "";
    if (tabela in tabelas) return json(umObjeto ? tabelas[tabela][0] : tabelas[tabela]);
    semDado.push(`${req.method()} ${url.pathname}`);
    return json(umObjeto ? null : [], { "content-range": "*/0" });
  });
}

/*
 * As 9 telas do menu dos 2 perfis, mais 1 erro de carga (texto sobre o fundo tingido de vermelho do ErroCarga) e
 * 1 estado vazio (R19 UX/UI #86). Os pares do próprio --destructive (selo e contador de não lidas) ficam no
 * src/test/contraste.test.ts: aqui o axe aprovou o contador de 1 dígito mesmo com o vermelho clareado.
 */
const telas: Array<[string, string, object, string, Troca?]> = [
  ["painel do gestor", "/", perfilGestor, "Aprovações esperando o seu voto"],
  ["painel do fornecedor", "/", perfilFornecedor, "Complete o seu cadastro de fornecedor"],
  ["condomínios", "/condominios", perfilGestor, "Edifício Aroeira"],
  ["necessidades", "/listas", perfilGestor, "Manutenção elétrica"],
  ["oportunidades", "/oportunidades", perfilFornecedor, "Pintura da fachada"],
  ["minhas propostas", "/propostas", perfilFornecedor, "Manutenção elétrica"],
  ["contratações", "/contratacoes", perfilGestor, "Seu voto"],
  ["notificações", "/notificacoes", perfilGestor, "Contratação aprovada"],
  ["meu cadastro de fornecedor", "/fornecedor", perfilFornecedor, "Meu cadastro de fornecedor"],
  ["contratações com erro de carga", "/contratacoes", perfilGestor, "Falha simulada do banco", { minhas_contratacoes: "erro" }],
  ["necessidades vazias", "/listas", perfilGestor, "Nenhuma lista aqui.", { minhas_listas: [] }],
];

for (const [nome, rota, perfil, texto, troca] of telas) {
  test(`${nome}: contraste de cor sem violações no navegador`, async ({ page }) => {
    const semDado: string[] = [];
    await simularSupabase(page, perfil, semDado, troca);
    await page.goto(rota);
    await expect(page.getByText(texto).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Notificações, 3 não lidas" })).toBeVisible();
    const resultado = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    /* Toda chamada ao Supabase teve dado próprio: nenhuma parte da tela ficou vazia por falta de simulação (R19 QA #86) */
    expect(semDado).toEqual([]);
    const achados = resultado.violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(" ")}: ${n.any[0]?.message ?? v.id}`));
    expect(achados, `chamadas sem dado próprio: ${semDado.join(", ") || "nenhuma"}`).toEqual([]);
    /* A regra precisa ter conferido a tela de verdade: o próprio texto esperado e mais que o menu sozinho */
    const conferidos = resultado.passes.find((p) => p.id === "color-contrast")?.nodes ?? [];
    /* O texto vem da página pelo seletor de cada elemento: o html que o axe devolve vem encurtado (ícones SVG) */
    const textos = await page.evaluate((seletores) => seletores.map((s) => document.querySelector(s)?.textContent ?? ""), conferidos.map((n) => String(n.target[0])));
    expect(textos.some((x) => x.includes(texto)), `a regra não conferiu "${texto}"`).toBe(true);
    expect(conferidos.length).toBeGreaterThan(5);
  });
}

/* Fim de contraste-logado.spec.ts */
