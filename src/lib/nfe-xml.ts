// Lê o XML da NF-e de compra (o arquivo que o fornecedor manda por e-mail) no próprio navegador.
export type NfeItem = { code: string; ean: string | null; description: string; unit: string; quantity: number; unit_cost_cents: number; total_cents: number; ncm: string | null };
export type Nfe = {
  key: string | null; number: string; series: string; date: string | null; total_cents: number; freight_cents: number;
  supplier: { cnpj: string | null; name: string; trade_name: string | null; city: string | null; phone: string | null; email: string | null };
  items: NfeItem[]; installments: { number: string; due_date: string; amount_cents: number }[];
};

const cents = (v: string | null | undefined) => Math.round(Number(v ?? 0) * 100);

export function parseNfeXml(xml: string): Nfe {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("Arquivo inválido: não é um XML.");
  // por nome local (funciona com e sem o namespace da NF-e)
  const all = (parent: Element | Document, tag: string) => Array.from(parent.getElementsByTagName("*")).filter((e) => e.localName === tag);
  const one = (parent: Element | Document, tag: string) => all(parent, tag)[0] ?? null;
  const txt = (parent: Element | Document | null, tag: string) => (parent ? one(parent, tag)?.textContent?.trim() ?? null : null);
  const inf = one(doc, "infNFe");
  if (!inf) throw new Error("Este XML não é de uma NF-e (procure o arquivo .xml que o fornecedor enviou junto com o PDF).");
  const ide = one(inf, "ide"); const emit = one(inf, "emit"); const ender = emit ? one(emit, "enderEmit") : null;
  const tot = one(inf, "ICMSTot");
  const keyAttr = inf.getAttribute("Id")?.replace(/^NFe/, "") ?? null;
  const prodTotal = cents(txt(tot, "vProd"));
  const freight = cents(txt(tot, "vFrete")) + cents(txt(tot, "vSeg")) + cents(txt(tot, "vOutro")) - cents(txt(tot, "vDesc"));

  const items: NfeItem[] = all(inf, "det").map((det) => {
    const prod = one(det, "prod")!;
    const qty = Number(txt(prod, "qCom") ?? 0);
    const vProd = cents(txt(prod, "vProd"));
    const ipi = cents(txt(one(det, "IPI") ?? null, "vIPI"));
    // custo real = produto + IPI + rateio de frete/seguro/outras despesas - descontos
    const share = prodTotal > 0 ? (vProd / prodTotal) * freight : 0;
    const total = vProd + ipi + Math.round(share);
    const ean = txt(prod, "cEAN");
    return {
      code: txt(prod, "cProd") ?? "", ean: ean && /^\d{8,14}$/.test(ean) ? ean : null, description: txt(prod, "xProd") ?? "",
      unit: (txt(prod, "uCom") ?? "un").toLowerCase(), quantity: qty, unit_cost_cents: qty > 0 ? Math.round(total / qty) : 0, total_cents: total, ncm: txt(prod, "NCM"),
    };
  });
  const installments = all(inf, "dup").map((d) => ({
    number: txt(d, "nDup") ?? "", due_date: txt(d, "dVenc") ?? "", amount_cents: cents(txt(d, "vDup")),
  })).filter((d) => d.due_date && d.amount_cents > 0);
  const date = txt(ide, "dhEmi") ?? txt(ide, "dEmi");
  return {
    key: keyAttr && /^\d{44}$/.test(keyAttr) ? keyAttr : null, number: txt(ide, "nNF") ?? "", series: txt(ide, "serie") ?? "",
    date: date ? date.slice(0, 10) : null, total_cents: cents(txt(tot, "vNF")), freight_cents: Math.max(freight, 0),
    supplier: { cnpj: txt(emit, "CNPJ") ?? txt(emit, "CPF"), name: txt(emit, "xNome") ?? "Fornecedor", trade_name: txt(emit, "xFant"),
      city: ender ? [txt(ender, "xMun"), txt(ender, "UF")].filter(Boolean).join("/") : null, phone: txt(ender, "fone"), email: txt(emit, "email") },
    items, installments,
  };
}
