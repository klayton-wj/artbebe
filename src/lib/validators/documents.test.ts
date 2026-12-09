import { describe, expect, it } from "vitest";
import { isValidCnpj, isValidCpf, isValidPhone, maskCnpj, maskCpf, maskPhone, maskCep } from "./documents";

describe("CPF", () => {
  it("aceita válidos com ou sem máscara", () => {
    expect(isValidCpf("529.982.247-25")).toBe(true);
    expect(isValidCpf("11144477735")).toBe(true);
  });
  it("recusa inválidos e repetidos", () => {
    expect(isValidCpf("529.982.247-24")).toBe(false);
    expect(isValidCpf("111.111.111-11")).toBe(false);
    expect(isValidCpf("123")).toBe(false);
  });
  it("mascara", () => expect(maskCpf("52998224725")).toBe("529.982.247-25"));
});

describe("CNPJ", () => {
  it("aceita numérico", () => expect(isValidCnpj("11.222.333/0001-81")).toBe(true));
  it("aceita alfanumérico (2026)", () => {
    expect(isValidCnpj("12.ABC.345/01DE-35")).toBe(true);
    expect(isValidCnpj("12abc34501de35")).toBe(true);
  });
  it("recusa DV errado", () => {
    expect(isValidCnpj("11.222.333/0001-80")).toBe(false);
    expect(isValidCnpj("12.ABC.345/01DE-36")).toBe(false);
  });
  it("mascara alfanumérico", () => expect(maskCnpj("12abc34501de35")).toBe("12.ABC.345/01DE-35"));
});

describe("telefone e CEP", () => {
  it("celular e fixo", () => {
    expect(isValidPhone("(11) 96324-8173")).toBe(true);
    expect(isValidPhone("(11) 3333-4444")).toBe(true);
    expect(isValidPhone("(11) 8888-777")).toBe(false);
  });
  it("máscaras", () => {
    expect(maskPhone("11963248173")).toBe("(11) 96324-8173");
    expect(maskCep("01310100")).toBe("01310-100");
  });
});
