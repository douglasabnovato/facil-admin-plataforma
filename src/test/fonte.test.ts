/*
 * fonte.test.ts — a Poppins vem do próprio site, nos pesos que o app usa, com a licença junto (#16).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const raiz = process.cwd();
const ler = (arquivo: string) => readFileSync(path.join(raiz, arquivo), "utf8");

describe("fonte do site", () => {
  it("o index.html não pede nada ao Google Fonts", () => {
    expect(ler("index.html")).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
  });

  it.each([400, 500, 600, 700])("o peso %i tem arquivo próprio e não bloqueia o texto", (peso) => {
    const bloco = ler("src/index.css").split("@font-face").find((b) => b.includes(`font-weight: ${peso};`)) ?? "";
    expect(bloco).toContain("font-display: swap");
    const arquivo = bloco.match(/url\("\.\/(fonts\/[^"]+)"\)/)?.[1] ?? "ausente";
    expect(existsSync(path.join(raiz, "src", arquivo))).toBe(true);
  });

  it("a licença da fonte vai junto", () => {
    expect(ler("src/fonts/OFL.txt")).toContain("SIL Open Font License");
  });
});

/* Fim de fonte.test.ts */
