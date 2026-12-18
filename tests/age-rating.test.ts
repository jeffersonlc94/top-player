import { describe, expect, it } from "vitest";
import { brazilianAgeRating } from "../src/models/ageRating";

describe("brazilianAgeRating", () => {
  it("reconhece a escala brasileira", () => {
    expect(brazilianAgeRating("L")).toBe("L");
    expect(brazilianAgeRating("Livre")).toBe("L");
    expect(brazilianAgeRating("12")).toBe("12");
    expect(brazilianAgeRating("A14")).toBe("14");
    expect(brazilianAgeRating("16+")).toBe("16");
    expect(brazilianAgeRating(" 18 anos ")).toBe("18");
  });
  it("converte classificações americanas", () => {
    expect(brazilianAgeRating("PG-13")).toBe("12");
    expect(brazilianAgeRating("R")).toBe("16");
    expect(brazilianAgeRating("TV-MA")).toBe("18");
  });
  it("ignora valores desconhecidos", () => {
    expect(brazilianAgeRating("")).toBeUndefined();
    expect(brazilianAgeRating("NR")).toBeUndefined();
    expect(brazilianAgeRating(undefined)).toBeUndefined();
  });
});
