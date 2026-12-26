/**
 * robots.spec.ts — /robots.txt responde texto, e não o index.html do fallback da SPA (#65).
 * O vercel.json reescreve tudo para /index.html, mas a Vercel serve antes os arquivos que existem no build (public/).
 * Este teste roda no build servido pelo vite preview, como os demais.
 */
import { expect, test } from "@playwright/test";

test("/robots.txt responde texto, com User-agent, e não o HTML da SPA", async ({ request }) => {
  const resposta = await request.get("/robots.txt");
  expect(resposta.status()).toBe(200);
  expect(resposta.headers()["content-type"]).toContain("text/plain");
  const texto = await resposta.text();
  expect(texto).not.toContain("<html");
  const regras = texto.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  expect(regras[0]).toBe("User-agent: *");
  expect(regras).toContain("Allow: /");
  /* Bloquear o rastreamento esconderia do buscador o noindex do index.html */
  expect(regras).not.toContain("Disallow: /");
});
