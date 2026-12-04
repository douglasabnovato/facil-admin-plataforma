/// <reference types="node" />
/*
 * titulos-cartoes.test.tsx — o nível dos títulos dos cartões (#74). O CardTitle aceita a tag (as="h2"),
 * mantém o visual de antes e, nas telas logadas, fica logo abaixo do h1 da página, sem pular para o h3.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { CardTitle } from "@/components/ui/card";

describe("CardTitle", () => {
  it("usa h3 quando a tela não escolhe a tag", () => {
    render(<CardTitle>Padrão</CardTitle>);
    expect(screen.getByRole("heading", { level: 3, name: "Padrão" })).toBeInTheDocument();
  });

  it("usa a tag escolhida", () => {
    render(<CardTitle as="h2">Escolhido</CardTitle>);
    expect(screen.getByRole("heading", { level: 2, name: "Escolhido" })).toBeInTheDocument();
  });

  it("mantém as classes de antes: o text-lg das telas tira o leading-none, com qualquer tag", () => {
    render(<><CardTitle className="text-lg">Antes</CardTitle><CardTitle as="h2" className="text-lg">Depois</CardTitle></>);
    const esperado = "font-semibold tracking-tight text-lg";
    expect(screen.getByRole("heading", { level: 3, name: "Antes" })).toHaveAttribute("class", esperado);
    expect(screen.getByRole("heading", { level: 2, name: "Depois" })).toHaveAttribute("class", esperado);
  });
});

/* Todo arquivo .tsx de src/features, para conferir o código-fonte das telas. */
function telas(dir = path.resolve(__dirname, "../features")): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    return statSync(p).isDirectory() ? telas(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("títulos dos cartões nas telas", () => {
  const usos = telas().flatMap((arquivo) =>
    (readFileSync(arquivo, "utf-8").match(/<CardTitle\b[^>]*>/g) ?? []).map((tag) => ({
      arquivo: path.relative(path.resolve(__dirname, ".."), arquivo).split(path.sep).join("/"),
      tag,
    })),
  );

  it("as telas usam o CardTitle (8 telas, 20 títulos)", () => {
    expect(new Set(usos.map((u) => u.arquivo)).size).toBe(8);
    expect(usos).toHaveLength(20);
  });

  it('todo CardTitle das telas escolhe o nível as="h2", porque fica logo abaixo do h1 da página', () => {
    expect(usos.filter((u) => !/\bas="h2"/.test(u.tag))).toEqual([]);
  });
});

/* Fim de titulos-cartoes.test.tsx */
