"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarHeart, Check, Gift, Share2 } from "lucide-react";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter } from "@/components/store/store-footer";
import { ProductImage } from "@/components/store/product-image";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { giftContext } from "@/lib/cart";
import { imageUrl } from "@/lib/catalog";
import { brl, cn } from "@/lib/utils";

type GiftList = {
  id: string; slug: string; title: string; baby_name: string | null; parents_names: string | null; event_date: string | null; message: string | null; is_owner: boolean;
  items: { id: string; variant_id: string; desired_qty: number; note: string | null; product_slug: string; product_name: string; variant_name: string; image: string | null; price_cents: number; available: boolean; bought_qty: number }[];
};

function Lista() {
  const slug = useSearchParams().get("l") ?? "";
  const router = useRouter();
  const [list, setList] = useState<GiftList | null | undefined>(undefined);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!isSupabaseConfigured || !slug) { setList(null); return; }
    getSupabase().rpc("get_gift_list", { p_slug: slug }).then(({ data }) => setList((data as GiftList) ?? null));
  }, [slug]);

  if (list === undefined) return <main className="mx-auto max-w-5xl px-5 py-16 text-tinta-soft">Carregando a lista...</main>;
  if (!list) return (
    <main className="mx-auto max-w-xl px-5 py-16 text-center">
      <h1 className="text-4xl">Lista não encontrada</h1>
      <p className="mt-3 text-tinta-soft">Confira o link com quem te enviou. Quer montar a sua?</p>
      <Link href="/listas/" className="mt-6 inline-flex min-h-12 items-center rounded-full bg-rosa px-6 font-extrabold text-white">Criar minha lista</Link>
    </main>
  );
  const date = list.event_date ? new Date(list.event_date + "T12:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" }) : null;
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) { try { await navigator.share({ title: list.title, url }); return; } catch { /* cancelado */ } }
    await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2500);
  };
  const gift = (i: GiftList["items"][number]) => { giftContext.set({ slug: list.slug, title: list.title }); router.push(`/produto/${i.product_slug}/`); };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-5 sm:py-12">
      <header className="relative overflow-hidden rounded-[2rem] bg-algodao-100 p-6 text-center sm:p-10">
        <span className="stitch-in pointer-events-none absolute inset-0 rounded-[2rem] text-algodao" aria-hidden />
        <Gift className="mx-auto size-10 text-rosa" aria-hidden />
        <p className="mt-2 font-script text-2xl text-rosa">lista de presentes</p>
        <h1 className="text-4xl sm:text-6xl">{list.title}</h1>
        {list.parents_names && <p className="mt-2 text-lg font-semibold">{list.parents_names}</p>}
        {date && <p className="mt-2 inline-flex items-center gap-2 text-tinta-soft"><CalendarHeart className="size-5" aria-hidden /> {date}</p>}
        {list.message && <p className="mx-auto mt-4 max-w-xl whitespace-pre-line">{list.message}</p>}
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button onClick={share} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-white px-5 font-extrabold"><Share2 className="size-4" aria-hidden /> {copied ? "Link copiado" : "Compartilhar"}</button>
          {list.is_owner && <Link href={`/listas/?l=${list.slug}`} className="inline-flex min-h-12 items-center rounded-full bg-tinta px-5 font-extrabold text-white">Editar a lista</Link>}
        </div>
      </header>

      <p className="mt-6 text-center text-tinta-soft">Escolha um presente, conclua a compra e pronto: a lista atualiza sozinha. Nomes bordados são conferidos antes da produção.</p>
      <ul className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {list.items.map((i, n) => {
          const done = i.bought_qty >= i.desired_qty;
          return (
            <li key={i.id} className={cn("flex flex-col rounded-[1.5rem] bg-white p-2 sm:p-3", done && "opacity-70")}>
              <div className="relative aspect-square overflow-hidden rounded-[1.2rem] bg-nuvem">
                <ProductImage src={imageUrl(i.image)} alt={i.product_name} seed={n} />
                {done && <span className="absolute inset-x-2 top-2 flex items-center justify-center gap-1 rounded-full bg-ok px-2 py-1 text-xs font-black text-white"><Check className="size-3.5" aria-hidden /> Já presenteado</span>}
              </div>
              <div className="flex flex-1 flex-col px-1 pt-2">
                <h2 className="font-sans text-[0.95rem] font-bold leading-snug">{i.product_name}</h2>
                <p className="text-sm text-tinta-soft">{i.variant_name}</p>
                {i.note && <p className="mt-1 text-sm italic">“{i.note}”</p>}
                <p className="mt-auto pt-2 font-display text-xl">{brl(i.price_cents)}</p>
                <p className="text-xs font-bold text-tinta-soft">{Math.min(i.bought_qty, i.desired_qty)} de {i.desired_qty} presenteados</p>
                <button disabled={done || !i.available} onClick={() => gift(i)}
                  className="mt-2 min-h-11 rounded-full bg-rosa px-3 text-sm font-extrabold text-white disabled:bg-tinta/20 disabled:text-tinta-soft">
                  {done ? "Completo" : i.available ? "Presentear" : "Indisponível"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      {list.items.length === 0 && <p className="mt-8 rounded-3xl bg-white p-8 text-center text-tinta-soft">A lista ainda não tem presentes.</p>}
    </main>
  );
}

export default function ListaPage() {
  return <><StoreHeader /><Suspense><Lista /></Suspense><StoreFooter /></>;
}
