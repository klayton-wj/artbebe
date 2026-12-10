"use client";
// Catálogo de revenda em A4, com a cara da loja: capa, "como funciona" explicado para quem nunca revendeu,
// produtos por categoria com foto grande, preço para revender x sugestão de venda e quanto a revendedora ganha.
import { useEffect, useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { CheckField } from "@/components/ui/field";
import { Btn, PageHeader, Panel, Segmented } from "@/components/erp/kit";
import { QrCode } from "@/components/erp/codes";
import { getSupabase } from "@/lib/supabase/client";
import { fetchWholesalePrices, imageUrl } from "@/lib/catalog";
import { SITE_URL } from "@/lib/site-url";
import { brl } from "@/lib/utils";

type CatProduct = { id: string; name: string; slug: string; description: string | null; images: string[]; reference: string | null; dimensions: string | null;
  production_days: number; is_customizable: boolean; sold_wholesale: boolean; categories: { name: string; slug: string; sort_order: number } | null;
  product_variants: { id: string; sku: string; name: string; retail_price_cents: number; active: boolean; sort_order: number }[] };
type Settings = { wholesale_min_first_order_cents: number; wholesale_min_reorder_cents: number; whatsapp_number: string | null; pickup_enabled: boolean;
  catalog_payment_text: string | null; company_cnpj: string | null; instagram_handle: string | null };
const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
const BANDS = ["#e4f3fc", "#fdeef2", "#fff6d9", "#e3f6ef", "#efe9fb", "#f3ece3"];

export function Catalogo() {
  const [products, setProducts] = useState<CatProduct[]>([]);
  const [wholesale, setWholesale] = useState<Record<string, number>>({});
  const [s, setS] = useState<Settings | null>(null);
  const [mode, setMode] = useState<"revenda" | "varejo">("revenda");
  const [opts, setOpts] = useState({ description: true, qr: true });
  const [cats, setCats] = useState<Set<string>>(new Set());
  useEffect(() => {
    const db = getSupabase();
    db.from("products").select("id, name, slug, description, images, reference, dimensions, production_days, is_customizable, sold_wholesale, categories(name, slug, sort_order), product_variants(id, sku, name, retail_price_cents, active, sort_order)")
      .eq("active", true).order("name").then(async ({ data }) => {
        const list = ((data as unknown as CatProduct[]) ?? []).map((p) => ({ ...p, product_variants: p.product_variants.filter((v) => v.active).sort((a, b) => a.sort_order - b.sort_order) }));
        setProducts(list);
        setCats(new Set(list.map((p) => p.categories?.name ?? "Outros")));
        setWholesale(await fetchWholesalePrices(list.flatMap((p) => p.product_variants.map((v) => v.id))));
      });
    db.from("settings").select("wholesale_min_first_order_cents, wholesale_min_reorder_cents, whatsapp_number, pickup_enabled, catalog_payment_text, company_cnpj, instagram_handle")
      .maybeSingle().then(({ data }) => setS(data as Settings));
  }, []);
  const groups = useMemo(() => {
    const m = new Map<string, { order: number; list: CatProduct[] }>();
    products.filter((p) => mode === "varejo" || p.sold_wholesale !== false).forEach((p) => {
      const k = p.categories?.name ?? "Outros"; const g = m.get(k) ?? { order: p.categories?.sort_order ?? 99, list: [] }; g.list.push(p); m.set(k, g);
    });
    return [...m.entries()].sort((a, b) => a[1].order - b[1].order).map(([name, g]) => ({ name, list: g.list }));
  }, [products, mode]);
  const allCats = groups.map((g) => g.name);
  const shown = groups.filter((g) => cats.has(g.name));
  const wa = s?.whatsapp_number || "5511963248173";
  const waFmt = wa.replace(/^55(\d{2})(\d{5})(\d{4})$/, "($1) $2-$3");
  const month = (() => { const t = new Date().toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); return t[0].toUpperCase() + t.slice(1); })();
  const prodDays = Math.max(0, ...products.map((p) => p.production_days || 0));

  return (
    <div>
      <PageHeader title="Catálogo de revenda" description="Pronto para mandar às revendedoras em PDF ou imprimir. Toque em Imprimir e escolha “Salvar como PDF”."
        actions={<Btn onClick={() => window.print()}><Printer className="size-4" aria-hidden /> Imprimir / salvar PDF</Btn>} />
      <div className="mb-5 grid gap-3 print:hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Versão">
          <Segmented label="Versão" value={mode} onChange={setMode} items={[["revenda", "Para revendedoras (atacado)"], ["varejo", "Para clientes (varejo)"]]} />
          <div className="mt-3 flex flex-wrap gap-x-5">
            <CheckField label="Descrição dos produtos" checked={opts.description} onChange={(e) => setOpts({ ...opts, description: e.target.checked })} />
            <CheckField label="QR Code para a loja" checked={opts.qr} onChange={(e) => setOpts({ ...opts, qr: e.target.checked })} />
          </div>
          {mode === "revenda" && <p className="mt-2 text-sm text-tinta-soft">A versão de revenda mostra o preço de atacado. Mande só para revendedoras aprovadas.</p>}
        </Panel>
        <Panel title="Categorias">
          <div className="flex flex-wrap gap-x-5">
            {allCats.map((c) => <CheckField key={c} label={c} checked={cats.has(c)} onChange={(e) => { const n = new Set(cats); if (e.target.checked) n.add(c); else n.delete(c); setCats(n); }} />)}
          </div>
        </Panel>
      </div>

      <div className="catalog mx-auto flex max-w-[210mm] flex-col gap-6 print:gap-0">
        {/* Capa */}
        <section className="cat-page relative flex flex-col items-center justify-between overflow-hidden bg-[#e4f3fc] p-[14mm] text-center">
          <span className="pointer-events-none absolute inset-[7mm] rounded-[10mm] border-2 border-dashed border-[#9ccbeb]" aria-hidden />
          <div className="relative mt-[18mm] flex flex-col items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${base}/logo-artbebe.png`} alt="Art Bebê" className="size-[42mm] rounded-full bg-white p-[3mm]" />
            <p className="mt-[8mm] font-script text-[13mm] leading-none text-rosa">enxoval feito com carinho</p>
            <h1 className="mt-[4mm] font-display text-[22mm] leading-[0.95] text-tinta">{mode === "revenda" ? "Catálogo de revenda" : "Catálogo"}</h1>
            <p className="mt-[5mm] text-[5mm] font-bold text-tinta-soft">{month}</p>
          </div>
          <div className="relative grid w-full grid-cols-3 gap-[4mm] text-[3.6mm] font-bold text-tinta">
            {["Direto da fábrica em São Paulo", "Personalizamos com o nome do bebê", mode === "revenda" ? `Pedido mínimo de ${brl(s?.wholesale_min_first_order_cents ?? 50000)}` : "Enviamos para todo o Brasil"].map((t) => (
              <span key={t} className="rounded-[4mm] bg-white px-[3mm] py-[3mm]">{t}</span>))}
          </div>
          <div className="relative mb-[4mm] flex items-center gap-[5mm] text-left text-[4mm]">
            {opts.qr && <QrCode value={`${SITE_URL}/${mode === "revenda" ? "revenda/" : ""}`} size={86} className="rounded bg-white p-[1.5mm]" />}
            <p><strong className="block text-[5mm]">WhatsApp {waFmt}</strong>@{s?.instagram_handle ?? "artbebeenxoval"}<br />{SITE_URL.replace(/^https?:\/\//, "")}</p>
          </div>
        </section>

        {/* Como funciona */}
        {mode === "revenda" && (
          <section className="cat-page bg-white p-[14mm]">
            <p className="font-script text-[9mm] leading-none text-rosa">antes de escolher</p>
            <h2 className="font-display text-[12mm] leading-tight text-tinta">Como funciona a revenda</h2>
            <ol className="mt-[8mm] grid grid-cols-2 gap-[5mm]">
              {[
                ["Faça seu cadastro", "No site, com o CNPJ da sua loja (MEI também vale). A gente confere e libera os preços de atacado."],
                ["Monte o pedido", `O pedido mínimo é de ${brl(s?.wholesale_min_first_order_cents ?? 50000)} na primeira compra${s && s.wholesale_min_reorder_cents !== s.wholesale_min_first_order_cents ? ` e ${brl(s.wholesale_min_reorder_cents)} nas próximas` : ""}. Pode misturar produtos, cores e tamanhos.`],
                ["Personalize, se quiser", "Peças com nome bordado ficam ainda mais especiais. Você envia o nome e a cor da linha, e a gente confere a grafia com você antes de bordar."],
                ["Produção", `Peças a pronta entrega saem em poucos dias. Peças sob encomenda ou bordadas levam até ${prodDays || 7} dias úteis para ficar prontas.`],
                ["Entrega", `Enviamos para todo o Brasil pelos Correios e transportadoras${s?.pickup_enabled ? ", ou você retira na fábrica em São Paulo" : ""}. O frete é calculado no fechamento.`],
                ["Pagamento", s?.catalog_payment_text || "Pix, cartão ou boleto. Combine pelo WhatsApp a melhor forma para você."],
              ].map(([t, d], i) => (
                <li key={t} className="rounded-[4mm] border-2 border-dashed border-[#9ccbeb] p-[4mm]">
                  <span className="font-display text-[9mm] leading-none text-rosa">{i + 1}</span>
                  <strong className="mt-[1mm] block text-[4.6mm] text-tinta">{t}</strong>
                  <span className="text-[3.7mm] leading-snug text-tinta-soft">{d}</span>
                </li>))}
            </ol>
            <div className="mt-[8mm] rounded-[5mm] bg-[#fdeef2] p-[6mm]">
              <h3 className="font-display text-[7mm] text-tinta">Como ler os preços deste catálogo</h3>
              <div className="mt-[3mm] grid grid-cols-3 gap-[4mm] text-[3.6mm] leading-snug">
                <p><strong className="block text-[4.4mm] text-tinta">Você paga</strong>É o preço de atacado: o que você paga à Art Bebê por peça.</p>
                <p><strong className="block text-[4.4mm] text-tinta">Sugestão de venda</strong>Por quanto vendemos na nossa loja. Você pode vender por esse valor.</p>
                <p><strong className="block text-[4.4mm] text-ok">Você ganha</strong>A diferença por peça vendida, antes dos seus custos (embalagem, taxas).</p>
              </div>
            </div>
          </section>
        )}

        {/* Produtos por categoria */}
        {shown.map((g, gi) => (
          <section key={g.name} className="cat-flow bg-white">
            <header className="cat-band flex items-end justify-between px-[12mm] pb-[4mm] pt-[8mm]" style={{ background: BANDS[gi % BANDS.length] }}>
              <h2 className="font-display text-[11mm] leading-none text-tinta">{g.name}</h2>
              <span className="text-[3.6mm] font-bold text-tinta-soft">{g.list.length} produto(s)</span>
            </header>
            <div className="grid grid-cols-2 gap-[6mm] px-[12mm] py-[7mm]">
              {g.list.map((p) => {
                const prices = p.product_variants.map((v) => ({ v, w: wholesale[v.id] ?? null }));
                const sameRetail = new Set(prices.map((x) => x.v.retail_price_cents)).size === 1;
                const sameW = new Set(prices.map((x) => x.w)).size === 1;
                const one = sameRetail && sameW;
                return (
                  <article key={p.id} className="cat-card flex flex-col overflow-hidden rounded-[5mm] border border-[#e2e8f0]">
                    <div className="relative aspect-[4/3] bg-[#f2f5f9]">
                      {p.images[0] && <img src={imageUrl(p.images[0]) ?? ""} alt={p.name} className="size-full object-cover" />}
                      {p.is_customizable && <span className="absolute left-[3mm] top-[3mm] rounded-full bg-white px-[2.5mm] py-[0.8mm] text-[3mm] font-extrabold text-rosa">Pode bordar o nome</span>}
                      {opts.qr && <span className="absolute bottom-[2mm] right-[2mm] rounded bg-white p-[1mm]"><QrCode value={`${SITE_URL}/produto/${p.slug}/`} size={44} /></span>}
                    </div>
                    <div className="flex flex-1 flex-col p-[4mm]">
                      <h3 className="text-[4.4mm] font-extrabold leading-tight text-tinta">{p.name}</h3>
                      <p className="text-[3.2mm] text-tinta-soft">{[p.reference && `Ref. ${p.reference}`, p.dimensions].filter(Boolean).join(" · ")}</p>
                      {opts.description && p.description && <p className="mt-[1.5mm] line-clamp-3 text-[3.3mm] leading-snug text-tinta-soft">{p.description}</p>}
                      {p.product_variants.length > 1 && <p className="mt-[1.5mm] text-[3.2mm]"><strong>Opções:</strong> {p.product_variants.map((v) => v.name).join(", ")}</p>}
                      <div className="mt-auto pt-[3mm]">
                        {mode === "revenda" ? (
                          one ? <PriceBox w={prices[0].w} r={prices[0].v.retail_price_cents} /> : (
                            <table className="num w-full text-[3.2mm]">
                              <thead><tr className="text-left text-tinta-soft"><th className="font-bold">Opção</th><th className="text-right font-bold">Você paga</th><th className="text-right font-bold">Venda</th><th className="text-right font-bold text-ok">Ganha</th></tr></thead>
                              <tbody>{prices.map(({ v, w }) => (
                                <tr key={v.id} className="border-t border-[#e2e8f0]"><td className="py-[0.6mm]">{v.name}</td><td className="text-right font-extrabold">{w ? brl(w) : "consulte"}</td>
                                  <td className="text-right">{brl(v.retail_price_cents)}</td><td className="text-right font-bold text-ok">{w ? brl(v.retail_price_cents - w) : "—"}</td></tr>))}</tbody>
                            </table>
                          )
                        ) : (
                          <p className="num text-[6mm] font-extrabold text-tinta">{sameRetail ? brl(prices[0]?.v.retail_price_cents ?? 0) : `a partir de ${brl(Math.min(...prices.map((x) => x.v.retail_price_cents)))}`}</p>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}

        {/* Contracapa */}
        <section className="cat-page flex flex-col items-center justify-center gap-[6mm] bg-tinta p-[14mm] text-center text-white">
          <p className="font-script text-[11mm] leading-none text-algodao">vamos juntas?</p>
          <h2 className="font-display text-[14mm] leading-tight">Faça seu pedido</h2>
          <p className="max-w-[140mm] text-[4.6mm] text-white/80">Fale com a gente pelo WhatsApp: tiramos dúvidas, mandamos fotos e vídeos das peças e ajudamos a montar o pedido para a sua loja.</p>
          {opts.qr && <QrCode value={`https://wa.me/${wa}?text=${encodeURIComponent("Oi! Vi o catálogo e quero fazer um pedido.")}`} size={140} className="rounded-lg bg-white p-[2mm]" />}
          <p className="text-[6mm] font-extrabold">WhatsApp {waFmt}</p>
          <p className="text-[4mm] text-white/70">@{s?.instagram_handle ?? "artbebeenxoval"} · {SITE_URL.replace(/^https?:\/\//, "")}{s?.company_cnpj ? ` · CNPJ ${s.company_cnpj}` : ""}</p>
        </section>
      </div>
    </div>
  );
}

function PriceBox({ w, r }: { w: number | null; r: number }) {
  return (
    <div className="num grid grid-cols-3 gap-[2mm] rounded-[3mm] bg-[#f2f5f9] p-[2.5mm] text-center">
      <span><span className="block text-[2.8mm] font-bold text-tinta-soft">Você paga</span><strong className="text-[4.8mm] text-tinta">{w ? brl(w) : "consulte"}</strong></span>
      <span><span className="block text-[2.8mm] font-bold text-tinta-soft">Sugestão de venda</span><strong className="text-[4.2mm] text-tinta">{brl(r)}</strong></span>
      <span><span className="block text-[2.8mm] font-bold text-ok">Você ganha</span><strong className="text-[4.8mm] text-ok">{w ? brl(r - w) : "—"}</strong></span>
    </div>
  );
}
