"use client";
import { useCallback, useEffect, useState } from "react";
import { ImagePlus, Plus, Sparkles, Trash2, ArrowLeft, ArrowRight, Copy } from "lucide-react";
import { Btn as Button } from "@/components/erp/kit";
import { Alert, CheckField, SelectField, TextField } from "@/components/ui/field";
import { ProductImage } from "@/components/store/product-image";
import { Badge, Drawer, SectionHeader, centsToInput, inputToCents } from "./ui";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { blobToBase64, callFunction, compressImage, slugify, uploadImage } from "@/lib/functions";
import { productHref, type Category, type CustomField } from "@/lib/catalog";
import { brl, cn } from "@/lib/utils";

type VariantForm = { id?: string; sku: string; name: string; retail: string; compare: string; wholesale: string; weight: string; active: boolean };
type Form = {
  id?: string; name: string; slug: string; category_id: string; description: string; images: string[];
  featured: boolean; active: boolean; is_customizable: boolean; production_days: string;
  sold_retail: boolean; sold_wholesale: boolean; seo_title: string; seo_description: string; tags: string;
  reference: string; dimensions: string; variants: VariantForm[]; customization_schema: CustomField[];
};
type Row = {
  id: string; name: string; slug: string; images: string[]; active: boolean; featured: boolean; category_id: string | null;
  description: string | null; is_customizable: boolean; production_days: number; sold_retail: boolean; sold_wholesale: boolean;
  seo_title: string | null; seo_description: string | null; tags: string[]; reference: string | null; dimensions: string | null;
  customization_schema: CustomField[];
  product_variants: { id: string; sku: string; name: string; retail_price_cents: number; compare_at_price_cents: number | null; weight_grams: number; active: boolean; sort_order: number; wholesale_prices: { min_qty: number; unit_price_cents: number }[] }[];
};
type AiProduct = {
  name?: string; description?: string; category_slug?: string; tags?: string[]; seo_title?: string; seo_description?: string;
  suggested_retail_price_cents?: number; suggested_compare_at_price_cents?: number; suggested_wholesale_price_cents?: number;
  price_reasoning?: string; variants?: { name: string }[]; is_customizable?: boolean; promo_idea?: string; instagram_caption?: string;
};

const DEFAULT_SCHEMA: CustomField[] = [
  { key: "nome", label: "Nome do bebê", type: "text", required: true, max_length: 14 },
  { key: "cor_linha", label: "Cor da linha", type: "select", required: true, options: ["Rosa", "Azul", "Bege", "Verde água", "Cinza"] },
];
const emptyVariant = (): VariantForm => ({ sku: "", name: "", retail: "", compare: "", wholesale: "", weight: "500", active: true });
const emptyForm = (): Form => ({
  name: "", slug: "", category_id: "", description: "", images: [], featured: false, active: true, is_customizable: false,
  production_days: "0", sold_retail: true, sold_wholesale: true, seo_title: "", seo_description: "", tags: "", reference: "", dimensions: "",
  variants: [emptyVariant()], customization_schema: [],
});

function toForm(r: Row): Form {
  return {
    id: r.id, name: r.name, slug: r.slug, category_id: r.category_id ?? "", description: r.description ?? "", images: r.images,
    featured: r.featured, active: r.active, is_customizable: r.is_customizable, production_days: String(r.production_days),
    sold_retail: r.sold_retail, sold_wholesale: r.sold_wholesale, seo_title: r.seo_title ?? "", seo_description: r.seo_description ?? "",
    tags: (r.tags ?? []).join(", "), reference: r.reference ?? "", dimensions: r.dimensions ?? "", customization_schema: r.customization_schema ?? [],
    variants: [...r.product_variants].filter((v) => v.active).sort((a, b) => a.sort_order - b.sort_order).map((v) => ({
      id: v.id, sku: v.sku, name: v.name, retail: centsToInput(v.retail_price_cents), compare: centsToInput(v.compare_at_price_cents),
      wholesale: centsToInput(v.wholesale_prices?.find((w) => w.min_qty === 1)?.unit_price_cents), weight: String(v.weight_grams || ""), active: v.active,
    })),
  };
}

export function Produtos() {
  const [rows, setRows] = useState<Row[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    const sb = getSupabase();
    const [{ data, error }, { data: c }] = await Promise.all([
      sb.from("products").select("id, name, slug, images, active, featured, category_id, description, is_customizable, production_days, sold_retail, sold_wholesale, seo_title, seo_description, tags, reference, dimensions, customization_schema, product_variants(id, sku, name, retail_price_cents, compare_at_price_cents, weight_grams, active, sort_order, wholesale_prices(min_qty, unit_price_cents))").order("active", { ascending: false }).order("name"),
      sb.from("categories").select("id, name, slug, image_url, sort_order").order("sort_order"),
    ]);
    if (error) setError(friendlyError(error));
    setRows((data as unknown as Row[]) ?? []);
    setCats((c as Category[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const shown = rows.filter((r) => r.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div>
      <SectionHeader title="Produtos" text="Cadastre e edite o que aparece no site. Comece pela foto e deixe a IA sugerir nome, descrição, preço e SEO.">
        <Button onClick={() => setForm(emptyForm())}><Plus className="size-4" aria-hidden /> Novo produto</Button>
      </SectionHeader>
      {error && <div className="mt-6"><Alert tone="error">{error}</Alert></div>}
      <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Buscar produto" aria-label="Buscar produto"
        className="mt-6 h-11 w-full max-w-sm rounded-full border-2 border-tinta/10 bg-white px-4 focus:border-elefante-600 focus:outline-none" />
      <ul className="mt-4 flex flex-col gap-2">
        {shown.length === 0 && <li className="rounded-xl border border-linha bg-white p-6 text-tinta-soft">Nenhum produto ainda. Clique em &quot;Novo produto&quot;.</li>}
        {shown.map((r, i) => {
          const prices = r.product_variants.filter((v) => v.active).map((v) => v.retail_price_cents);
          return (
            <li key={r.id}>
              <button onClick={() => setForm(toForm(r))} className={cn("flex w-full items-center gap-4 rounded-xl border border-linha bg-white p-3 text-left hover:ring-2 hover:ring-elefante", !r.active && "opacity-60")}>
                <span className="size-16 shrink-0 overflow-hidden rounded-xl"><ProductImage src={r.images[0]} alt="" seed={i} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{r.name}</span>
                  <span className="text-sm text-tinta-soft">{prices.length ? (Math.min(...prices) === Math.max(...prices) ? brl(prices[0]) : `${brl(Math.min(...prices))} a ${brl(Math.max(...prices))}`) : "sem preço"} · {prices.length} {prices.length === 1 ? "opção" : "opções"}</span>
                </span>
                <span className="hidden gap-1 sm:flex">
                  {r.featured && <Badge tone="pink">Destaque</Badge>}
                  {!r.active && <Badge>Oculto</Badge>}
                  {!r.images.length && <Badge tone="warn">Sem foto</Badge>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {form && <Editor key={form.id ?? "novo"} initial={form} cats={cats} onClose={() => setForm(null)} onSaved={() => { setForm(null); load(); }} />}
    </div>
  );
}

function Editor({ initial, cats, onClose, onSaved }: { initial: Form; cats: Category[]; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Form>(initial);
  const [busy, setBusy] = useState<"" | "save" | "ai" | "upload">("");
  const [error, setError] = useState<string | null>(null);
  const [ai, setAi] = useState<AiProduct | null>(null);
  const [lastFile, setLastFile] = useState<File | null>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const setVar = (i: number, patch: Partial<VariantForm>) => setF((x) => ({ ...x, variants: x.variants.map((v, j) => (j === i ? { ...v, ...patch } : v)) }));

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setBusy("upload"); setError(null);
    try {
      const folder = f.slug || slugify(f.name) || "novo";
      const paths: string[] = [];
      for (const file of Array.from(files)) paths.push(await uploadImage(folder, file));
      setLastFile(files[0]);
      set("images", [...f.images, ...paths]);
    } catch (e) { setError(friendlyError(e)); }
    setBusy("");
  }

  async function fillWithAi() {
    setBusy("ai"); setError(null);
    try {
      let payload: Record<string, unknown> = { action: "produto", context: { name: f.name, description: f.description, variants: f.variants.map((v) => v.name).filter(Boolean) } };
      if (lastFile) payload = { ...payload, image_base64: await blobToBase64(await compressImage(lastFile, 1024)), image_mime: "image/webp" };
      else if (f.images[0]) payload = { ...payload, image_url: /^https?:/.test(f.images[0]) ? f.images[0] : `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/produtos/${f.images[0]}` };
      else throw new Error("Envie pelo menos uma foto para a IA analisar.");
      const r = await callFunction<AiProduct>("ai-assistente", payload);
      setAi(r);
      setF((x) => {
        const cat = cats.find((c) => c.slug === r.category_slug);
        const base = (r.name || x.name).split(" ").slice(0, 2).map((w) => w.slice(0, 3)).join("").toUpperCase();
        let variants = x.variants;
        const onlyEmpty = variants.length === 1 && !variants[0].name && !variants[0].retail;
        if (onlyEmpty && r.variants?.length) {
          variants = r.variants.slice(0, 12).map((v, i) => ({ ...emptyVariant(), name: v.name, sku: `AB-${base}-${i + 1}` }));
        }
        variants = variants.map((v) => ({
          ...v,
          sku: v.sku || `AB-${base}-${Math.floor(Math.random() * 900 + 100)}`,
          retail: v.retail || centsToInput(r.suggested_retail_price_cents),
          compare: v.compare || centsToInput(r.suggested_compare_at_price_cents || null),
          wholesale: v.wholesale || centsToInput(r.suggested_wholesale_price_cents || null),
        }));
        return {
          ...x,
          name: x.name || r.name || "",
          slug: x.slug || slugify(r.name || ""),
          description: x.description || r.description || "",
          category_id: x.category_id || cat?.id || "",
          tags: x.tags || (r.tags ?? []).join(", "),
          seo_title: x.seo_title || r.seo_title || "",
          seo_description: x.seo_description || r.seo_description || "",
          is_customizable: x.is_customizable || !!r.is_customizable,
          customization_schema: x.customization_schema.length || !r.is_customizable ? x.customization_schema : DEFAULT_SCHEMA,
          variants,
        };
      });
    } catch (e) { setError(friendlyError(e)); }
    setBusy("");
  }

  async function save() {
    setError(null);
    if (!f.name.trim()) return setError("Informe o nome do produto.");
    const variants = f.variants.map((v) => ({
      id: v.id, sku: v.sku.trim(), name: v.name.trim() || "Padrão", retail_price_cents: inputToCents(v.retail),
      compare_at_price_cents: inputToCents(v.compare), wholesale_price_cents: inputToCents(v.wholesale),
      weight_grams: Number(v.weight) || 0, active: v.active, attributes: v.name ? { opcao: v.name.trim() } : {},
    }));
    if (variants.some((v) => !v.sku)) return setError("Toda opção precisa de um código (SKU). Ex.: AB-LEN-ROSA");
    if (variants.some((v) => v.retail_price_cents == null)) return setError("Toda opção precisa de preço de venda.");
    setBusy("save");
    const { error } = await getSupabase().rpc("admin_save_product", {
      p: {
        id: f.id, name: f.name.trim(), slug: f.slug || slugify(f.name), category_id: f.category_id || null, description: f.description,
        images: f.images, featured: f.featured, active: f.active, is_customizable: f.is_customizable,
        customization_schema: f.is_customizable ? (f.customization_schema.length ? f.customization_schema : DEFAULT_SCHEMA) : [],
        production_days: Number(f.production_days) || 0, sold_retail: f.sold_retail, sold_wholesale: f.sold_wholesale,
        seo_title: f.seo_title, seo_description: f.seo_description,
        tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean), reference: f.reference, dimensions: f.dimensions, variants,
      },
    });
    setBusy("");
    if (error) return setError(friendlyError(error));
    onSaved();
  }

  const move = (i: number, d: number) => {
    const imgs = [...f.images]; const j = i + d;
    if (j < 0 || j >= imgs.length) return;
    [imgs[i], imgs[j]] = [imgs[j], imgs[i]]; set("images", imgs);
  };

  return (
    <Drawer open onClose={onClose} title={f.id ? "Editar produto" : "Novo produto"}
      footer={<>
        {f.id && <a href={productHref(f.slug)} target="_blank" rel="noreferrer" className="mr-auto self-center font-bold text-elefante-600 hover:underline">Ver no site</a>}
        <Button variant="secondary" onClick={onClose}>Cancelar</Button>
        <Button onClick={save} loading={busy === "save"}>Salvar produto</Button>
      </>}>
      <div className="flex flex-col gap-8">
        {error && <Alert tone="error">{error}</Alert>}

        <section>
          <h3 className="text-xl">Fotos</h3>
          <p className="text-sm text-tinta-soft">A primeira foto é a capa. Fotos quadradas e claras ficam melhores.</p>
          <ul className="mt-3 flex flex-wrap gap-3">
            {f.images.map((img, i) => (
              <li key={img} className="relative size-28 overflow-hidden rounded-2xl ring-1 ring-tinta/10">
                <ProductImage src={img} alt={`Foto ${i + 1}`} />
                <div className="absolute inset-x-0 bottom-0 flex justify-between bg-white/90 p-1">
                  <button onClick={() => move(i, -1)} aria-label="Mover para a esquerda"><ArrowLeft className="size-4" /></button>
                  <button onClick={() => set("images", f.images.filter((x) => x !== img))} aria-label="Remover foto" className="text-erro"><Trash2 className="size-4" /></button>
                  <button onClick={() => move(i, 1)} aria-label="Mover para a direita"><ArrowRight className="size-4" /></button>
                </div>
              </li>
            ))}
            <li>
              <label className={cn("grid size-28 cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-tinta/20 text-center text-sm font-bold text-tinta-soft hover:border-rosa hover:text-rosa", busy === "upload" && "animate-pulse")}>
                <span className="flex flex-col items-center gap-1"><ImagePlus className="size-6" aria-hidden />{busy === "upload" ? "Enviando..." : "Adicionar"}</span>
                <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => addPhotos(e.target.files)} />
              </label>
            </li>
          </ul>
          <div className="mt-4 rounded-2xl bg-algodao-100 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="max-w-md text-[0.95rem]"><strong>Preencher com IA:</strong> a IA olha a foto e sugere nome, descrição, categoria, cores, preço e SEO. Você revisa antes de salvar.</p>
              <Button onClick={fillWithAi} loading={busy === "ai"} className="bg-rosa hover:bg-rosa-escuro"><Sparkles className="size-4" aria-hidden /> Preencher com IA</Button>
            </div>
            {ai && (
              <div className="mt-4 flex flex-col gap-2 text-[0.95rem]">
                {ai.price_reasoning && <p><strong>Preço:</strong> {ai.price_reasoning}</p>}
                {ai.promo_idea && <p><strong>Ideia de promoção:</strong> {ai.promo_idea}</p>}
                {ai.instagram_caption && (
                  <p className="flex items-start gap-2"><span><strong>Legenda para o Instagram:</strong> {ai.instagram_caption}</span>
                    <button onClick={() => navigator.clipboard.writeText(ai.instagram_caption ?? "")} aria-label="Copiar legenda" className="shrink-0 text-elefante-600"><Copy className="size-4" /></button></p>
                )}
                <p className="text-sm text-tinta-soft">Campos que você já tinha preenchido não foram alterados.</p>
              </div>
            )}
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2">
          <TextField label="Nome do produto" value={f.name} onChange={(e) => { set("name", e.target.value); if (!f.id) set("slug", slugify(e.target.value)); }} className="sm:col-span-2" />
          <SelectField label="Categoria" value={f.category_id} onChange={(e) => set("category_id", e.target.value)}>
            <option value="">Sem categoria</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </SelectField>
          <TextField label="Endereço da página" value={f.slug} onChange={(e) => set("slug", slugify(e.target.value))} hint={`/produto/${f.slug || "..."}/`} />
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <label htmlFor="desc" className="text-sm font-bold">Descrição</label>
            <textarea id="desc" rows={6} value={f.description} onChange={(e) => set("description", e.target.value)}
              className="rounded-xl border-2 border-tinta/12 bg-white px-4 py-3 focus:border-elefante-600 focus:outline-none" />
          </div>
          <TextField label="Medidas" optional value={f.dimensions} onChange={(e) => set("dimensions", e.target.value)} placeholder="Ex.: 55 x 62 cm" />
          <TextField label="Referência interna" optional value={f.reference} onChange={(e) => set("reference", e.target.value)} />
        </section>

        <section>
          <h3 className="text-xl">Opções e preços</h3>
          <p className="text-sm text-tinta-soft">Uma linha por cor/tamanho. &quot;Preço de&quot; aparece riscado. Atacado só aparece para revendedores aprovados.</p>
          <div className="mt-3 flex flex-col gap-3">
            {f.variants.map((v, i) => (
              <div key={v.id ?? i} className="grid grid-cols-2 gap-3 rounded-2xl bg-nevoa p-3 sm:grid-cols-[1.3fr_1fr_.8fr_.8fr_.8fr_auto] sm:items-end">
                <TextField label="Opção (cor/tamanho)" value={v.name} onChange={(e) => setVar(i, { name: e.target.value })} placeholder="Rosa" />
                <TextField label="Código (SKU)" value={v.sku} onChange={(e) => setVar(i, { sku: e.target.value.toUpperCase() })} placeholder="AB-LEN-ROSA" />
                <TextField label="Preço (R$)" inputMode="decimal" value={v.retail} onChange={(e) => setVar(i, { retail: e.target.value })} placeholder="135,00" />
                <TextField label="Preço de (R$)" inputMode="decimal" value={v.compare} onChange={(e) => setVar(i, { compare: e.target.value })} placeholder="150,00" />
                <TextField label="Atacado (R$)" inputMode="decimal" value={v.wholesale} onChange={(e) => setVar(i, { wholesale: e.target.value })} placeholder="80,00" />
                <button onClick={() => set("variants", f.variants.filter((_, j) => j !== i))} disabled={f.variants.length === 1} aria-label="Remover opção"
                  className="mb-3 grid size-10 place-items-center justify-self-end rounded-full text-erro hover:bg-white disabled:opacity-30"><Trash2 className="size-5" /></button>
              </div>
            ))}
            <Button variant="secondary" onClick={() => set("variants", [...f.variants, { ...emptyVariant(), retail: f.variants[0]?.retail ?? "", compare: f.variants[0]?.compare ?? "", wholesale: f.variants[0]?.wholesale ?? "" }])} className="self-start">
              <Plus className="size-4" aria-hidden /> Adicionar opção
            </Button>
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          <CheckField label="Mostrar em destaque na página inicial" checked={f.featured} onChange={(e) => set("featured", e.target.checked)} />
          <CheckField label="Visível no site" checked={f.active} onChange={(e) => set("active", e.target.checked)} />
          <CheckField label="Vende no varejo" checked={f.sold_retail} onChange={(e) => set("sold_retail", e.target.checked)} />
          <CheckField label="Vende no atacado" checked={f.sold_wholesale} onChange={(e) => set("sold_wholesale", e.target.checked)} />
          <CheckField label="Personalizável (nome bordado)" checked={f.is_customizable} onChange={(e) => set("is_customizable", e.target.checked)} />
          <TextField label="Dias úteis de produção" inputMode="numeric" value={f.production_days} onChange={(e) => set("production_days", e.target.value.replace(/\D/g, ""))} hint="0 = pronta entrega" />
        </section>

        <section className="grid gap-4">
          <h3 className="text-xl">Google (SEO)</h3>
          <TextField label="Título no Google" value={f.seo_title} maxLength={70} onChange={(e) => set("seo_title", e.target.value)} hint={`${f.seo_title.length}/60 recomendados`} />
          <TextField label="Descrição no Google" value={f.seo_description} maxLength={170} onChange={(e) => set("seo_description", e.target.value)} hint={`${f.seo_description.length}/155 recomendados`} />
          <TextField label="Palavras-chave" value={f.tags} onChange={(e) => set("tags", e.target.value)} hint="Separadas por vírgula. Ex.: kit berço, linho, enxoval" />
          <div className="rounded-2xl border border-tinta/10 p-4">
            <p className="text-sm text-tinta-soft">Prévia no Google</p>
            <p className="mt-1 text-lg text-[#1a0dab]">{f.seo_title || `${f.name || "Nome do produto"} | Art Bebê`}</p>
            <p className="text-sm text-ok">artbebe.com.br › produto › {f.slug || "..."}</p>
            <p className="text-sm text-tinta-soft">{f.seo_description || f.description.slice(0, 155) || "Descrição que aparece no resultado da busca."}</p>
          </div>
        </section>
      </div>
    </Drawer>
  );
}
