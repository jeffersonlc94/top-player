import { expect, test } from "vitest";
import { searchText, titleMatcher } from "../src/models/searchText";

test("busca ignora acentos nos dois lados", () => {
  expect(titleMatcher("acao")("Missão em Ação")).toBe(true);
  expect(titleMatcher("ÓRFÃ")("A orfa")).toBe(true);
  expect(titleMatcher("coracao")("Paixão")).toBe(false);
});
test("busca trata pontuação como espaço e aceita nomes digitados juntos", () => {
  for (const query of ["homem aranha", "homemaranha", "Homem-Aranha"])
    expect(titleMatcher(query)("Homem-Aranha: Sem Volta")).toBe(true);
  expect(titleMatcher("som sol surf")("Som, Sol & Surf")).toBe(true);
  expect(titleMatcher("mar")("Um Ar")).toBe(false);
});
test("busca vazia aceita tudo e variantes ² viram número", () => {
  expect(titleMatcher("  -")("Qualquer")).toBe(true);
  expect(searchText("ESPN 1 HD²")).toBe("espn 1 hd2");
});
