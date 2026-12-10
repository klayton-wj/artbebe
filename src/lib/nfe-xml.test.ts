// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { parseNfeXml } from "./nfe-xml";

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe35261212345678000195550010000004561000004567" versao="4.00">
<ide><serie>1</serie><nNF>456</nNF><dhEmi>2026-12-05T10:00:00-03:00</dhEmi></ide>
<emit><CNPJ>12345678000195</CNPJ><xNome>TECELAGEM EXEMPLO LTDA</xNome><xFant>Tecelagem Exemplo</xFant><enderEmit><xMun>Americana</xMun><UF>SP</UF><fone>1934567890</fone></enderEmit></emit>
<det nItem="1"><prod><cProd>TEC-01</cProd><cEAN>SEM GTIN</cEAN><xProd>TECIDO PERCAL 200 FIOS</xProd><NCM>52083200</NCM><uCom>M</uCom><qCom>100.0000</qCom><vUnCom>20.00</vUnCom><vProd>2000.00</vProd></prod>
<imposto><IPI><IPITrib><vIPI>100.00</vIPI></IPITrib></IPI></imposto></det>
<det nItem="2"><prod><cProd>ZIP-9</cProd><cEAN>7891000315507</cEAN><xProd>ZIPER 20CM</xProd><uCom>UN</uCom><qCom>500</qCom><vUnCom>0.40</vUnCom><vProd>200.00</vProd></prod></det>
<total><ICMSTot><vProd>2200.00</vProd><vFrete>110.00</vFrete><vSeg>0</vSeg><vDesc>0</vDesc><vOutro>0</vOutro><vNF>2410.00</vNF></ICMSTot></total>
<cobr><dup><nDup>001</nDup><dVenc>2027-01-05</dVenc><vDup>1205.00</vDup></dup><dup><nDup>002</nDup><dVenc>2027-02-05</dVenc><vDup>1205.00</vDup></dup></cobr>
</infNFe></NFe></nfeProc>`;

describe("XML da NF-e de compra", () => {
  it("lê fornecedor, itens com custo real e duplicatas", () => {
    const n = parseNfeXml(XML);
    expect(n.key).toBe("35261212345678000195550010000004561000004567");
    expect(n.number).toBe("456");
    expect(n.supplier.cnpj).toBe("12345678000195");
    expect(n.supplier.city).toBe("Americana/SP");
    expect(n.total_cents).toBe(241000);
    expect(n.items).toHaveLength(2);
    // tecido: 2000 + IPI 100 + frete rateado 100 (2000/2200 de 110) = 2200 / 100 m = R$ 22,00
    expect(n.items[0].unit_cost_cents).toBe(2200);
    expect(n.items[0].ean).toBeNull();
    expect(n.items[1].ean).toBe("7891000315507");
    expect(n.installments.map((i) => i.amount_cents)).toEqual([120500, 120500]);
  });
  it("recusa arquivo que não é NF-e", () => {
    expect(() => parseNfeXml("<a/>")).toThrow(/NF-e/);
  });
});
