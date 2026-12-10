"use client";
import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ExternalLink, Gift, Plus, Share2, Trash2 } from "lucide-react";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/auth/auth-provider";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter } from "@/components/store/store-footer";
import { Button } from "@/components/ui/button";
import { Alert, SelectField, TextField } from "@/components/ui/field";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { slugify } from "@/lib/functions";
import { brl } from "@/lib/utils";

type List = { id: string; slug: string; title: string; baby_name: string | null; parents_names: string | null; event_date: string | null; message: string | null; is_public: boolean };
type Item = { id: string; desired_qty: number; note: string | null; variant_id: string; product_variants: { name: string; retail_price_cents: number; products: { name: string } } };
type VariantOpt = { id: string; name: string; retail_price_cents: number; products: { name: string; active: boolean } };

const shareUrl = (slug: string) => `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH || ""}/lista/?l=${slug}`;

function Listas() {
  const params = useSearchParams();
  const addVariant = params.get("add");
  const { profile } = useAuth();
  const [lists, setLists] = useState<List[]>([]);
  const [current, setCurrent] = useState<List | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [variants, setVariants] = useState<VariantOpt[]>([]);
  const [pick, setPick] = useState("");
  const [qty, setQty] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [form, setForm] = useState({ title: "", baby_name: "", parents_names: "", event_date: "", message: "" });
  const db = getSupabase();

  const loadLists = useCallback(async () => {
    const { data } = await db.from("gift_lists").select("id, slug, title, baby_name, parents_names, event_date, message, is_public").eq("owner_id", profile?.id ?? "").order("created_at", { ascending: false });
    const l = (data as List[]) ?? [];
    setLists(l);
    setCurrent((cur) => l.find((x) => x.slug === (params.get("l") ?? cur?.slug)) ?? l[0] ?? null);
  }, [db, profile?.id, params]);
  useEffect(() => { loadLists(); }, [loadLists]);
  useEffect(() => {
    db.from("product_variants").select("id, name, retail_price_cents, products!inner(name, active)").eq("active", true).eq("products.active", true).order("name")
      .then(({ data }) => setVariants((data as unknown as VariantOpt[]) ?? []));
  }, [db]);
  const loadItems = useCallback(async () => {
    if (!current) return setItems([]);
    const { data } = await db.from("gift_list_items").select("id, desired_qty, note, variant_id, product_variants(name, retail_price_cents, products(name))").eq("list_id", current.id).order("sort").order("created_at");
    setItems((data as unknown as Item[]) ?? []);
  }, [db, current]);
  useEffect(() => { loadItems(); }, [loadItems]);
  useEffect(() => { if (addVariant) setPick(addVariant); }, [addVariant]);

  async function createList(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    if (form.title.trim().length < 3) return setError("Dê um nome para a lista, por exemplo: Chá de bebê da Helena.");
    const slug = `${slugify(form.baby_name || form.title)}-${Math.random().toString(36).slice(2, 6)}`.slice(0, 60);
    const { error } = await db.from("gift_lists").insert({ slug, title: form.title.trim(), baby_name: form.baby_name || null, parents_names: form.parents_names || null, event_date: form.event_date || null, message: form.message || null });
    if (error) return setError(friendlyError(error));
    setForm({ title: "", baby_name: "", parents_names: "", event_date: "", message: "" });
    await loadLists();
  }
  async function addItem() {
    if (!current || !pick) return;
    setError(null);
    const { error } = await db.from("gift_list_items").upsert({ list_id: current.id, variant_id: pick, desired_qty: Math.max(1, Number(qty) || 1), sort: items.length }, { onConflict: "list_id,variant_id" });
    if (error) return setError(friendlyError(error));
    setPick(""); setQty("1"); setOk("Presente adicionado."); setTimeout(() => setOk(null), 2000); loadItems();
  }
  async function removeItem(id: string) { await db.from("gift_list_items").delete().eq("id", id); loadItems(); }
  async function share() {
    if (!current) return;
    const url = shareUrl(current.slug);
    if (navigator.share) { try { await navigator.share({ title: current.title, url }); return; } catch { /* cancelado */ } }
    await navigator.clipboard.writeText(url); setOk("Link copiado."); setTimeout(() => setOk(null), 2500);
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-5 sm:py-10">
      <p className="font-script text-2xl text-rosa">para o chá de bebê</p>
      <h1 className="text-4xl sm:text-5xl">Minha lista de presentes</h1>
      <p className="mt-2 max-w-2xl text-tinta-soft">Escolha os itens do enxoval, mande o link para a família e acompanhe o que já foi presenteado. Quem compra recebe tudo da nossa fábrica.</p>
      {error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}
      {ok && <div className="mt-4"><Alert tone="ok">{ok}</Alert></div>}

      {lists.length > 1 && (
        <div className="mt-6 max-w-sm"><SelectField label="Lista" value={current?.slug ?? ""} onChange={(e) => setCurrent(lists.find((l) => l.slug === e.target.value) ?? null)}>
          {lists.map((l) => <option key={l.id} value={l.slug}>{l.title}</option>)}
        </SelectField></div>
      )}

      {current ? (
        <section className="mt-6 rounded-[2rem] bg-white p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-3">
            <Gift className="size-7 text-rosa" aria-hidden /><h2 className="text-3xl">{current.title}</h2>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button variant="secondary" onClick={share}><Share2 className="size-4" aria-hidden /> Compartilhar</Button>
              <Link href={`/lista/?l=${current.slug}`} className="inline-flex min-h-12 items-center gap-1 rounded-full px-4 font-bold text-elefante-600"><ExternalLink className="size-4" aria-hidden /> Ver como os convidados</Link>
            </div>
          </div>
          <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-3 rounded-2xl bg-nuvem p-4 sm:grid-cols-[minmax(0,1fr)_100px_auto] sm:items-end">
            <SelectField label="Adicionar presente" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Escolha um produto</option>
              {variants.map((v) => <option key={v.id} value={v.id}>{v.products.name} — {v.name} ({brl(v.retail_price_cents)})</option>)}
            </SelectField>
            <TextField label="Quantidade" type="number" min={1} max={50} inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
            <Button onClick={addItem} disabled={!pick} className="mb-0.5"><Plus className="size-4" aria-hidden /> Adicionar</Button>
          </div>
          <ul className="mt-4 divide-y divide-tinta/8">
            {items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-3">
                <span className="flex-1"><strong>{i.product_variants.products.name}</strong><span className="block text-sm text-tinta-soft">{i.product_variants.name} · {i.desired_qty} un. · {brl(i.product_variants.retail_price_cents)}</span></span>
                <button onClick={() => removeItem(i.id)} aria-label="Tirar da lista" className="grid size-11 place-items-center rounded-full text-tinta-soft hover:bg-nuvem hover:text-erro"><Trash2 className="size-5" /></button>
              </li>
            ))}
            {items.length === 0 && <li className="py-6 text-center text-tinta-soft">Nenhum presente ainda. Escolha acima ou toque em &ldquo;Pôr na lista&rdquo; na página de um produto.</li>}
          </ul>
        </section>
      ) : null}

      <section className="mt-8 rounded-[2rem] bg-algodao-100 p-5 sm:p-7">
        <h2 className="text-2xl">{lists.length ? "Criar outra lista" : "Criar a lista"}</h2>
        <form onSubmit={createList} className="mt-4 grid gap-3 sm:grid-cols-2">
          <TextField label="Nome da lista" placeholder="Chá de bebê da Helena" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="sm:col-span-2" />
          <TextField label="Nome do bebê" optional value={form.baby_name} onChange={(e) => setForm({ ...form, baby_name: e.target.value })} />
          <TextField label="Papais" optional placeholder="Ana e Pedro" value={form.parents_names} onChange={(e) => setForm({ ...form, parents_names: e.target.value })} />
          <TextField label="Data do chá" optional type="date" value={form.event_date} onChange={(e) => setForm({ ...form, event_date: e.target.value })} />
          <TextField label="Recado para os convidados" optional value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
          <div className="sm:col-span-2"><Button type="submit">Criar lista</Button></div>
        </form>
      </section>
    </main>
  );
}

export default function ListasPage() {
  return <><StoreHeader /><RequireAuth><Suspense><Listas /></Suspense></RequireAuth><StoreFooter /></>;
}
