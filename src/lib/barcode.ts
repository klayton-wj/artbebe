// Gera as barras de EAN-13 (códigos de 13 dígitos) e Code 128-B (qualquer texto, ex.: SKU) como módulos 0/1.
// Desenhado em SVG pelo componente <Barcode>, nítido em qualquer impressora de etiqueta.

const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

export function ean13Check(d12: string): number {
  const s = d12.split("").reduce((acc, c, i) => acc + Number(c) * (i % 2 ? 3 : 1), 0);
  return (10 - (s % 10)) % 10;
}
export const isEan13 = (c: string) => /^\d{13}$/.test(c) && ean13Check(c.slice(0, 12)) === Number(c[12]);

export function ean13Modules(code: string): string {
  const d = code.split("").map(Number);
  const par = PARITY[d[0]];
  let m = "101";
  for (let i = 1; i <= 6; i++) m += (par[i - 1] === "L" ? L : G)[d[i]];
  m += "01010";
  for (let i = 7; i <= 12; i++) m += R[d[i]];
  return m + "101";
}

// Code 128: tabela de padrões (larguras barra/espaço) dos símbolos 0..106
const C128 = ["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232","2331112"];

export function code128Modules(text: string): string {
  const vals = [104]; // Start B
  for (const ch of text) { const c = ch.charCodeAt(0); vals.push(c >= 32 && c <= 126 ? c - 32 : 0); }
  const check = vals.reduce((s, v, i) => s + v * (i === 0 ? 1 : i), 0) % 103;
  vals.push(check, 106);
  let m = "";
  for (const v of vals) {
    C128[v].split("").forEach((w, i) => { m += (i % 2 ? "0" : "1").repeat(Number(w)); });
  }
  return m;
}

export function barcodeModules(code: string): { modules: string; kind: "EAN13" | "CODE128" } {
  return isEan13(code) ? { modules: ean13Modules(code), kind: "EAN13" } : { modules: code128Modules(code), kind: "CODE128" };
}
