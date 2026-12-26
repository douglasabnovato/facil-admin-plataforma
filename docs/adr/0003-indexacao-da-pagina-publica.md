# ADR 0003: indexação da página pública

**Data:** 09/12/2026. **Situação:** Proposta, aguardando o responsável. Esta ADR foi escrita por um agente; o responsável confirma ou troca a decisão.

## Contexto

O `index.html` traz `<meta name="robots" content="noindex">` desde o primeiro commit (`6bf529a`, 29/09/2026), sem motivo registrado. Com ele, nenhuma página do site entra nos buscadores, nem a `/demonstracao`, que é pública.

Até a #65, `/robots.txt` devolvia o próprio `index.html`: o `vercel.json` reescreve toda rota para a SPA. O Lighthouse marcava esse robots.txt como inválido, e o SEO deu 54 na linha de base de 23/11/2026 (douglasabnovato/douglasabnovato#73).

## Decisão proposta

- **Manter o `noindex` até o responsável decidir.** O site é um painel de gestão, e a demonstração usa dados fictícios. Indexar ou não é decisão de produto.
- **Servir um `robots.txt` real** (`public/robots.txt`), que libera o rastreamento. O `noindex` só funciona se o buscador puder ler a página; um `Disallow: /` esconderia a meta.

## Consequências

- `/robots.txt` responde texto (`User-agent: *`), conferido por `e2e/robots.spec.ts`.
- **Se o `noindex` ficar:** o item do robots.txt passa no Lighthouse, e a nota de SEO continua abaixo de 90 por causa do `noindex`. Essa nota fica registrada como aceita.
- **Se o responsável quiser indexar a `/demonstracao`:** sai o `noindex` do `index.html`, ou ele fica só nas rotas logadas, e o SEO é medido de novo (meta ≥ 90).

## Fim de 0003-indexacao-da-pagina-publica.md
