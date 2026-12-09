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
};

/* Token no formato JWT, só para o supabase-js aceitar a sessão guardada; nenhum servidor o confere. */
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const expira = Math.floor(Date.now() / 1000) + 3600;
const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: "u1", role: "authenticated", exp: expira })}.assinatura-ficticia`;
const usuario = { id: "u1", aud: "authenticated", role: "authenticated", email: "teste@exemplo.com", app_metadata: {}, user_metadata: {}, created_at: "2026-11-01T00:00:00Z" };
const sessao = { access_token: token, refresh_token: "renovacao-ficticia", token_type: "bearer", expires_in: 3600, expires_at: expira, user: usuario };

/* Responde o Supabase fictício; o que não tem dado próprio volta vazio e fica anotado em `semDado`. */
async function simularSupabase(page: Page, perfil: object, semDado: string[]) {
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
    if (url.pathname === "/rest/v1/fornecedores") return json(umObjeto ? fornecedor : [fornecedor]);
    if (url.pathname === "/rest/v1/notificacoes" && req.method() === "HEAD") return rota.fulfill({ status: 200, headers: { "content-range": "*/3", ...cors }, body: "" });
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1];
    if (rpc && rpc in rpcs) return json(rpcs[rpc]);
    semDado.push(`${req.method()} ${url.pathname}`);
    return json(umObjeto ? null : [], { "content-range": "*/0" });
  });
}

const telas: Array<[string, string, object, string]> = [
  ["painel do gestor", "/", perfilGestor, "Aprovações esperando o seu voto"],
  ["necessidades", "/listas", perfilGestor, "Manutenção elétrica"],
  ["oportunidades", "/oportunidades", perfilFornecedor, "Pintura da fachada"],
  ["contratações", "/contratacoes", perfilGestor, "Seu voto"],
];

for (const [nome, rota, perfil, texto] of telas) {
  test(`${nome}: contraste de cor sem violações no navegador`, async ({ page }) => {
    const semDado: string[] = [];
    await simularSupabase(page, perfil, semDado);
    await page.goto(rota);
    await expect(page.getByText(texto).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Notificações, 3 não lidas" })).toBeVisible();
    const resultado = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    const achados = resultado.violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(" ")}: ${n.any[0]?.message ?? v.id}`));
    expect(achados, `chamadas sem dado próprio: ${semDado.join(", ") || "nenhuma"}`).toEqual([]);
    /* A regra precisa ter conferido texto de verdade, e não uma tela vazia */
    expect(resultado.passes.find((p) => p.id === "color-contrast")?.nodes.length ?? 0).toBeGreaterThan(10);
  });
}

/* Fim de contraste-logado.spec.ts */
