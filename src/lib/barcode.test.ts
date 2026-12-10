import { describe, expect, it } from "vitest";
import { barcodeModules, code128Modules, ean13Check, ean13Modules, isEan13 } from "./barcode";

describe("código de barras", () => {
  it("calcula o dígito do EAN-13 (exemplo real 7891000315507)", () => {
    expect(ean13Check("789100031550")).toBe(7);
    expect(isEan13("7891000315507")).toBe(true);
    expect(isEan13("7891000315508")).toBe(false);
  });
  it("EAN-13 tem 95 módulos com guardas", () => {
    const m = ean13Modules("2000000000015");
    expect(m).toHaveLength(95);
    expect(m.startsWith("101")).toBe(true);
    expect(m.slice(45, 50)).toBe("01010");
  });
  it("Code 128 tem 11 módulos por símbolo + parada", () => {
    expect(code128Modules("AB-301")).toHaveLength(11 * (6 + 2) + 13);
    expect(barcodeModules("AB-301").kind).toBe("CODE128");
    expect(barcodeModules("2000000000015").kind).toBe("EAN13");
  });
});
