"use client";
import { useEffect, useState } from "react";
import { Star } from "lucide-react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Review = { id: string; rating: number; body: string | null; photo_url: string | null; author_name: string; author_city: string | null; reply: string | null; created_at: string };

export function Stars({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("inline-flex", className)} aria-label={`${value.toLocaleString("pt-BR")} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden className={cn("size-4", n <= Math.round(value) ? "fill-sol text-sol" : "text-tinta/20")} />)}
    </span>
  );
}

/** Nota média (para o topo da página do produto). */
export function RatingSummary({ productId }: { productId: string }) {
  const [r, setR] = useState<{ reviews: number; average: number } | null>(null);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    getSupabase().from("v_product_ratings").select("reviews, average").eq("product_id", productId).maybeSingle().then(({ data }) => setR(data as typeof r));
  }, [productId]);
  if (!r?.reviews) return null;
  return <a href="#avaliacoes" className="mt-2 inline-flex items-center gap-2 text-sm font-bold"><Stars value={Number(r.average)} /> {Number(r.average).toLocaleString("pt-BR")} ({r.reviews} avaliações)</a>;
}

/** Avaliações aprovadas pela loja. */
export function ProductReviews({ productId }: { productId: string }) {
  const [list, setList] = useState<Review[]>([]);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    getSupabase().from("product_reviews").select("id, rating, body, photo_url, author_name, author_city, reply, created_at")
      .eq("product_id", productId).eq("status", "APROVADA").order("created_at", { ascending: false }).limit(30)
      .then(({ data }) => setList((data as Review[]) ?? []));
  }, [productId]);
  return (
    <section id="avaliacoes" className="mt-16 scroll-mt-32">
      <h2 className="text-3xl">Avaliações</h2>
      {list.length === 0 ? (
        <p className="mt-3 text-tinta-soft">Ainda sem avaliações. Quem compra recebe um convite para avaliar depois da entrega.</p>
      ) : (
        <ul className="mt-5 grid gap-4 md:grid-cols-2">
          {list.map((r) => (
            <li key={r.id} className="rounded-3xl bg-white p-5">
              <div className="flex items-center gap-2"><Stars value={r.rating} /><strong>{r.author_name}</strong>{r.author_city && <span className="text-sm text-tinta-soft">· {r.author_city}</span>}</div>
              {r.body && <p className="mt-2">{r.body}</p>}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.photo_url && <img src={r.photo_url} alt={`Foto enviada por ${r.author_name}`} loading="lazy" className="mt-3 aspect-square w-32 rounded-2xl object-cover" />}
              {r.reply && <p className="mt-3 rounded-2xl bg-nuvem p-3 text-sm"><strong>Art Bebê:</strong> {r.reply}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
