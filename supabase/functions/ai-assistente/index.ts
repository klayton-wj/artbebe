// IA do painel (Google Gemini, plano gratuito).
// Segredos: GEMINI_API_KEY (obrigatório), GEMINI_MODEL (opcional).
// Privacidade: no plano gratuito o Google pode usar o conteúdo para melhorar os
// produtos dele. Por isso esta função recebe só fotos e dados de PRODUTO — nunca
// dados de clientes ou pedidos.

// ---------- utilitários (iguais nas 3 funções; arquivo único para colar no painel do Supabase) ----------
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

export function env(name: string, required = true): string {
  const v = Deno.env.get(name) ?? "";
  if (required && !v) throw new HttpError(503, `Configuração pendente: defina o segredo ${name} em Edge Functions > Secrets.`);
  return v;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Cliente com service_role (ignora RLS) — use só depois de checar permissão. */
export function adminClient(): SupabaseClient {
  return createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
}

/** Usuário logado + papel, a partir do JWT enviado pelo site. */
export async function currentUser(req: Request): Promise<{ id: string; role: string; email: string } | null> {
  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return null;
  const admin = adminClient();
  const { data } = await admin.auth.getUser(auth.slice(7));
  if (!data.user) return null;
  const { data: profile } = await admin.from("profiles").select("role, status").eq("id", data.user.id).maybeSingle();
  if (!profile || profile.status === "BLOQUEADO") return null;
  return { id: data.user.id, role: profile.role, email: data.user.email ?? "" };
}

export async function requireRole(req: Request, roles: string[]) {
  const user = await currentUser(req);
  if (!user) throw new HttpError(401, "Entre na sua conta.");
  if (!roles.includes(user.role)) throw new HttpError(403, "Seu usuário não tem acesso a esta função.");
  return user;
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    try {
      return await fn(req);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      console.error(err);
      return json({ error: err instanceof Error ? err.message : String(err) }, status);
    }
  };
}

// ---------- função ----------
const BRAND = `Você é o assistente de e-commerce da Art Bebê, fabricante e atacadista de enxoval de bebê
em São Paulo há 20 anos (kits de berço, lençóis, ninhos, almofadas de amamentação, panos de boca,
peças com nome bordado). Público: mães, pais e quem vai presentear (varejo) e lojistas/revendedoras
(atacado, pedido mínimo de R$ 500). Tom: acolhedor, claro, sem exageros, português do Brasil.
Nunca invente certificações, composição de tecido ou medidas que não estejam na foto ou no contexto.
Quando não souber algo, deixe o campo vazio ("") em vez de chutar.`;

type Body = {
  action: "produto" | "cupons" | "banner";
  image_base64?: string;
  image_mime?: string;
  image_url?: string;
  context?: Record<string, unknown>;
};

async function toInline(body: Body) {
  if (body.image_base64) return { mime_type: body.image_mime || "image/jpeg", data: body.image_base64 };
  if (body.image_url) {
    const res = await fetch(body.image_url);
    if (!res.ok) throw new HttpError(400, "Não consegui abrir a imagem informada.");
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > 7_000_000) throw new HttpError(400, "Imagem muito grande (máx. 7 MB).");
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return { mime_type: res.headers.get("content-type") || "image/jpeg", data: btoa(bin) };
  }
  return null;
}

async function gemini(prompt: string, image: { mime_type: string; data: string } | null) {
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";
  const parts: unknown[] = [{ text: prompt }];
  if (image) parts.push({ inline_data: image });
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env("GEMINI_API_KEY") },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: BRAND }] },
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.6 },
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    const msg = data?.error?.message ?? res.statusText;
    if (res.status === 429) throw new HttpError(429, "Limite gratuito da IA atingido por agora. Tente de novo em alguns minutos.");
    throw new HttpError(502, `A IA não respondeu: ${msg}`);
  }
  const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
  try {
    return JSON.parse(text.replace(/^```json\s*|\s*```$/g, ""));
  } catch {
    throw new HttpError(502, "A IA respondeu num formato inesperado. Tente de novo.");
  }
}

Deno.serve(handle(async (req) => {
  await requireRole(req, ["ADMIN"]);
  const body = (await req.json()) as Body;
  const db = adminClient();

  if (body.action === "produto") {
    const [{ data: cats }, { data: refs }] = await Promise.all([
      db.from("categories").select("name, slug").eq("active", true),
      db.from("products").select("name, product_variants(retail_price_cents)").eq("active", true).limit(30),
    ]);
    const reference = (refs ?? []).map((p: { name: string; product_variants: { retail_price_cents: number }[] }) =>
      `${p.name}: R$ ${(Math.min(...p.product_variants.map((v) => v.retail_price_cents)) / 100).toFixed(2)}`).join("\n");
    const prompt = `Analise a foto e as informações do produto e prepare o cadastro para a loja.
Informações já preenchidas pelo dono (respeite o que estiver preenchido): ${JSON.stringify(body.context ?? {})}
Categorias disponíveis (use um destes slugs): ${JSON.stringify(cats ?? [])}
Preços atuais da loja, para manter coerência:
${reference}

Responda SOMENTE com JSON neste formato:
{
  "name": "nome comercial curto (até 60 caracteres)",
  "description": "descrição de 2 a 4 parágrafos curtos, benefícios primeiro, com lista do que vem no kit se der para ver",
  "category_slug": "um slug da lista",
  "tags": ["até 6 palavras-chave de busca"],
  "seo_title": "até 60 caracteres, termina com | Art Bebê",
  "seo_description": "até 155 caracteres, com o benefício principal e 'direto da fábrica'",
  "suggested_retail_price_cents": 0,
  "suggested_compare_at_price_cents": 0,
  "suggested_wholesale_price_cents": 0,
  "price_reasoning": "1 frase explicando o preço sugerido",
  "variants": [{"name": "ex.: Rosa", "attributes": {"cor": "Rosa"}}],
  "is_customizable": false,
  "promo_idea": "1 ideia de promoção para lançar o produto",
  "instagram_caption": "legenda curta para o post de lançamento, com 3 hashtags"
}`;
    return json(await gemini(prompt, await toInline(body)));
  }

  if (body.action === "cupons") {
    const { data: prods } = await db.from("products").select("name, featured, product_variants(retail_price_cents)").eq("active", true).limit(40);
    const prompt = `Crie 3 campanhas de cupom para aumentar as vendas do site no próximo mês.
Objetivo/contexto do dono: ${JSON.stringify(body.context ?? {})}
Catálogo: ${JSON.stringify(prods ?? [])}
Regras: desconto entre 5% e 15% ou frete grátis; sempre com valor mínimo; um dos cupons focado em revenda (ATACADO).
Responda SOMENTE com JSON:
{"coupons":[{"code":"MAIUSCULO-SEM-ESPACO","description":"texto que o cliente vê","discount_type":"PERCENTUAL|VALOR_FIXO|FRETE_GRATIS","discount_value":10,"min_subtotal_cents":15000,"audience":"VAREJO|ATACADO|null","days_valid":30,"reason":"por que essa campanha"}]}`;
    return json(await gemini(prompt, null));
  }

  if (body.action === "banner") {
    const prompt = `Escreva o texto de um banner de página inicial (estilo loja de enxoval) para: ${JSON.stringify(body.context ?? {})}.
Olhe a foto, se houver. Responda SOMENTE com JSON:
{"title":"até 34 caracteres, sem ponto final","subtitle":"até 110 caracteres, com o benefício e o preço se informado","cta_label":"até 18 caracteres, verbo de ação"}`;
    return json(await gemini(prompt, await toInline(body)));
  }

  throw new HttpError(400, "Ação desconhecida.");
}));
