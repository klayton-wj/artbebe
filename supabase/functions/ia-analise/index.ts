// Análise de vendas, lucro, estoque e buscas da loja com IA gratuita (Gemini → Groq → OpenRouter, nessa ordem).
// Só o dono. A IA recebe SÓ números agregados por produto/canal/mês e termos buscados — nunca nome, telefone,
// e-mail ou endereço de cliente.
// Segredos (pelo menos um): GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY.
// Opcionais: GEMINI_MODEL, GROQ_MODEL, OPENROUTER_MODEL.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const SCHEMA = `Responda SOMENTE com um JSON válido, sem markdown, neste formato:
{"resumo": "3 a 5 frases simples sobre como foi o período",
 "destaques": [{"titulo": "", "detalhe": ""}],
 "alertas": [{"titulo": "", "detalhe": ""}],
 "produtos_parados": [{"produto": "", "motivo_provavel": "", "acao": ""}],
 "buscas": [{"termo": "", "leitura": "", "acao": ""}],
 "acoes": [{"prioridade": "alta|media|baixa", "acao": "", "porque": ""}]}`;

const SYSTEM = `Você é consultor de varejo de uma pequena fábrica de enxoval de bebê em São Paulo (Art Bebê), que vende no site próprio,
no atacado para revendedoras, no WhatsApp e em marketplaces. Escreva em português do Brasil, para uma dona de fábrica que não é da
área de finanças: frases curtas, sem jargão (quando usar um termo como margem ou conversão, explique em poucas palavras).
Use SOMENTE os números fornecidos; não invente dados. Se houver poucos dados (poucas vendas ou visitas), diga isso com clareza e
sugira o que começar a medir. Para produto que não vende, use as pistas: poucas visitas = problema de divulgação/vitrine;
muitas visitas e poucas vendas = preço, fotos, descrição ou frete; carrinhos abandonados = frete ou forma de pagamento;
estoque alto sem saída = promoção ou kit. Para buscas sem resultado, diga se vale criar o produto ou ajustar nomes/tags.
Ações devem ser práticas e possíveis para uma fábrica pequena nesta semana. Máximo de 6 itens por lista.`;

async function callGemini(prompt: string, key: string) {
  const models = (Deno.env.get("GEMINI_MODEL") || "gemini-3.5-flash,gemini-2.5-flash").split(",").map((m) => m.trim());
  let last = "";
  for (const model of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYSTEM }] }, contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, responseMimeType: "application/json" } }),
    });
    if (r.ok) { const j = await r.json(); return { text: j.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "", provider: `Gemini (${model})` }; }
    last = `Gemini ${model}: ${r.status}`;
  }
  throw new Error(last);
}
async function callOpenAiLike(url: string, key: string, model: string, prompt: string, name: string, extra: Record<string, string> = {}) {
  const r = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}`, ...extra },
    body: JSON.stringify({ model, temperature: 0.4, response_format: { type: "json_object" },
      messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }] }),
  });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  const j = await r.json();
  return { text: j.choices?.[0]?.message?.content ?? "", provider: `${name} (${model})` };
}

function parseJson(t: string) {
  const s = t.replace(/^```(json)?/i, "").replace(/```$/, "").trim();
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  return JSON.parse(a >= 0 ? s.slice(a, b + 1) : s);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: u } = await admin.auth.getUser(auth.replace(/^Bearer /, ""));
    if (!u.user) return json({ error: "Entre na sua conta." }, 401);
    const { data: prof } = await admin.from("profiles").select("role, status").eq("id", u.user.id).maybeSingle();
    if (prof?.role !== "ADMIN" || prof.status === "BLOQUEADO") return json({ error: "Só o dono pode gerar a análise." }, 403);

    const keys = { gemini: Deno.env.get("GEMINI_API_KEY"), groq: Deno.env.get("GROQ_API_KEY"), openrouter: Deno.env.get("OPENROUTER_API_KEY") };
    if (!keys.gemini && !keys.groq && !keys.openrouter) {
      return json({ configured: false, message: "Coloque pelo menos uma chave grátis (GEMINI_API_KEY, GROQ_API_KEY ou OPENROUTER_API_KEY) em Edge Functions > Secrets." });
    }

    const body = await req.json().catch(() => ({}));
    const days = [7, 30, 60, 90, 180].includes(Number(body.days)) ? Number(body.days) : 30;
    // Os dados são lidos COM o login do dono (RLS e conferência de papel valem normalmente)
    const userDb = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false }, global: { headers: { Authorization: auth } } });
    const [perf, search, series, stock] = await Promise.all([
      userDb.rpc("product_performance", { p_days: days }),
      userDb.rpc("search_insights", { p_days: days }),
      userDb.rpc("finance_series", { p_months: 6 }),
      userDb.from("v_stock_position").select("product_name, name, on_hand, min_stock, track_stock, out_30d, coverage_days, value_cents").eq("active", true),
    ]);
    if (perf.error) return json({ error: perf.error.message }, 400);

    // Só agregados (sem nenhum dado de cliente)
    const produtos = (perf.data ?? []).map((p: Record<string, unknown>) => ({
      produto: p.name, categoria: p.category, preco_varejo: Number(p.retail_price_cents ?? 0) / 100,
      unidades: p.units, pedidos: p.orders, faturamento: Number(p.revenue_cents) / 100, lucro_bruto: Number(p.profit_cents) / 100, margem_pct: p.margin_percent,
      unidades_periodo_anterior: p.units_prev, faturamento_periodo_anterior: Number(p.revenue_prev_cents) / 100,
      visitas: p.views, conversao_pct: p.conversion_percent, carrinhos_abandonados: p.carts, estoque_pronta_entrega: p.stock_units,
      dias_sem_vender: p.days_since_last_sale, nota_media: p.rating, avaliacoes: p.reviews,
    }));
    const estoque = (stock.data ?? []).filter((s: Record<string, unknown>) => s.track_stock).map((s: Record<string, unknown>) => ({
      item: s.product_name ?? s.name, saldo: Number(s.on_hand), minimo: Number(s.min_stock), saida_30d: Number(s.out_30d), dias_de_cobertura: s.coverage_days, valor_parado: Number(s.value_cents) / 100,
    })).slice(0, 60);
    const prompt = `Período analisado: últimos ${days} dias (comparado com os ${days} dias anteriores).
PRODUTOS: ${JSON.stringify(produtos)}
BUSCAS NA LOJA (termo, vezes, resultados médios, vezes sem resultado): ${JSON.stringify((search.data ?? []).slice(0, 40))}
VENDAS E RESULTADO POR MÊS (R$): ${JSON.stringify((series.data ?? []).map((m: Record<string, unknown>) => ({ mes: m.month, vendas: Number(m.revenue_cents) / 100, lucro_vendas: Number(m.profit_cents) / 100, despesas: Number(m.expenses_cents) / 100, resultado: Number(m.result_cents) / 100, pedidos: m.orders })))}
ESTOQUE CONTROLADO: ${JSON.stringify(estoque)}
${SCHEMA}`;

    const tries: (() => Promise<{ text: string; provider: string }>)[] = [];
    if (keys.gemini) tries.push(() => callGemini(prompt, keys.gemini!));
    if (keys.groq) tries.push(() => callOpenAiLike("https://api.groq.com/openai/v1/chat/completions", keys.groq!, Deno.env.get("GROQ_MODEL") || "openai/gpt-oss-120b", prompt, "Groq"));
    if (keys.openrouter) tries.push(() => callOpenAiLike("https://openrouter.ai/api/v1/chat/completions", keys.openrouter!, Deno.env.get("OPENROUTER_MODEL") || "openai/gpt-oss-120b:free", prompt, "OpenRouter",
      { "HTTP-Referer": Deno.env.get("SITE_URL") || "https://artbebe.com.br", "X-Title": "Art Bebe Gestao" }));
    const errors: string[] = [];
    for (const t of tries) {
      try {
        const r = await t();
        const content = parseJson(r.text);
        const { data: saved } = await admin.from("ai_reports").insert({ kind: "VENDAS", period_days: days, provider: r.provider, content, created_by: u.user.id }).select("id, created_at").single();
        return json({ configured: true, provider: r.provider, content, id: saved?.id, created_at: saved?.created_at });
      } catch (e) { errors.push((e as Error).message); }
    }
    return json({ error: `As IAs não responderam agora (${errors.join("; ")}). Tente de novo em alguns minutos: no plano grátis há limite de pedidos por minuto.` }, 502);
  } catch (e) {
    return json({ error: (e as Error).message ?? "Erro" }, 500);
  }
});
