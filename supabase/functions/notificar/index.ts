// Avisos automáticos por e-mail e WhatsApp (fila notification_queue).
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
// Envia os avisos da fila (notification_queue): e-mail pelo Resend e WhatsApp pela API oficial (Cloud API).
// Chamada a cada 2 minutos pelo pg_cron (cabeçalho x-cron-secret) ou pela equipe no painel ("Enviar agora").
// Segredos:
//   (o segredo do pg_cron fica no Vault do banco: nada a configurar)
//   RESEND_API_KEY, EMAIL_FROM          ex.: "Art Bebê <pedidos@artbebe.com.br>" (domínio verificado no Resend)
//   WHATSAPP_TOKEN, WHATSAPP_PHONE_ID   da Meta (WhatsApp Business Cloud API)
//   SITE_URL                            para os links dos e-mails
// No WhatsApp, mensagem iniciada pela loja precisa de MODELO aprovado na Meta. Crie modelos em pt_BR com os nomes
// pedido_recebido, pagamento_aprovado, pedido_pronto, pedido_enviado, avaliar, carrinho_abandonado, revenda_aprovada
// e as variáveis {{1}} = primeiro nome, {{2}} = número do pedido, {{3}} = detalhe (rastreio ou link).

type Row = { id: number; channel: "EMAIL" | "WHATSAPP"; template: string; recipient: string; payload: Record<string, unknown>; attempts: number };

const brl = (c: unknown) => (Number(c ?? 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

function texts(t: string, p: Record<string, unknown>, site: string) {
  const nome = String(p.name || "tudo bem");
  const n = String(p.number ?? "");
  const pedido = `${site}/minha-conta/`;
  const map: Record<string, { subject: string; lines: string[]; detail: string }> = {
    PEDIDO_RECEBIDO: { subject: `Recebemos o seu pedido ${n}`, detail: pedido,
      lines: [`Oi, ${nome}! Recebemos o pedido ${n} (${brl(p.total_cents)}).`, "Assim que o pagamento for confirmado, ele entra na nossa produção."] },
    PAGAMENTO_APROVADO: { subject: `Pagamento aprovado: pedido ${n}`, detail: pedido,
      lines: [`Oi, ${nome}! O pagamento do pedido ${n} foi aprovado.`, "Já começamos a separar e bordar as suas peças. Avisamos quando sair para entrega."] },
    PEDIDO_PRONTO: { subject: `Seu pedido ${n} está pronto`, detail: pedido,
      lines: [`Oi, ${nome}! O pedido ${n} está pronto e vai ser postado em breve.`] },
    PEDIDO_ENVIADO: { subject: `Seu pedido ${n} foi enviado`, detail: String(p.tracking_code ?? pedido),
      lines: [`Oi, ${nome}! O pedido ${n} saiu para entrega.`, p.tracking_code ? `Código de rastreio: ${p.tracking_code}` : "Você acompanha pela sua conta no site."] },
    AVALIAR: { subject: "Como ficou o enxoval?", detail: pedido,
      lines: [`Oi, ${nome}! O pedido ${n} já chegou?`, "Conte como ficou: a sua avaliação ajuda outras mamães a escolher."] },
    CARRINHO_ABANDONADO: { subject: "Você esqueceu itens no carrinho", detail: `${site}/carrinho/`,
      lines: [`Oi, ${nome}! Os itens que você escolheu ainda estão no carrinho.`, "Se ficou alguma dúvida sobre tamanho, cor ou bordado, é só responder."] },
    REVENDA_APROVADA: { subject: "Sua revenda Art Bebê foi aprovada", detail: `${site}/entrar/`,
      lines: [`Oi, ${nome}! O cadastro da sua loja foi aprovado.`, "Entre no site para ver os preços de atacado. O pedido mínimo é de R$ 500."] },
  };
  return map[t] ?? { subject: "Art Bebê", lines: [`Oi, ${nome}!`], detail: site };
}

async function sendEmail(to: string, subject: string, lines: string[], link: string) {
  const html = `<div style="font-family:Arial,sans-serif;color:#1f3354;max-width:520px;margin:auto;padding:24px">
    <h2 style="color:#c63d6b;margin:0 0 16px">Art Bebê</h2>${lines.map((l) => `<p style="font-size:16px;line-height:1.5">${l}</p>`).join("")}
    <p><a href="${link}" style="display:inline-block;background:#1f3354;color:#fff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold">Abrir no site</a></p>
    <p style="font-size:13px;color:#51627d">Art Bebê · Fábrica de enxoval de bebê em São Paulo</p></div>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env("EMAIL_FROM"), to: [to], subject, html, text: lines.join("\n") + `\n\n${link}` }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
}

async function sendWhatsApp(to: string, template: string, params: string[]) {
  const res = await fetch(`https://graph.facebook.com/v21.0/${env("WHATSAPP_PHONE_ID")}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("WHATSAPP_TOKEN")}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", to, type: "template",
      template: { name: template.toLowerCase(), language: { code: "pt_BR" },
        components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text: text.slice(0, 900) })) }] },
    }),
  });
  if (!res.ok) throw new Error(`WhatsApp ${res.status}: ${await res.text()}`);
}

Deno.serve(handle(async (req) => {
  const db = adminClient();
  const cron = req.headers.get("x-cron-secret");
  const { data: secret } = await db.rpc("internal_secret", { p_name: "cron_secret" });
  if (!cron || !secret || cron !== secret) await requireRole(req, ["ADMIN", "ATENDIMENTO"]);

  const { data: s } = await db.from("settings").select("notify_email_enabled, notify_whatsapp_enabled").maybeSingle();
  const emailOn = !!(s?.notify_email_enabled && Deno.env.get("RESEND_API_KEY") && Deno.env.get("EMAIL_FROM"));
  const waOn = !!(s?.notify_whatsapp_enabled && Deno.env.get("WHATSAPP_TOKEN") && Deno.env.get("WHATSAPP_PHONE_ID"));
  const channels = [emailOn && "EMAIL", waOn && "WHATSAPP"].filter(Boolean) as string[];
  if (!channels.length) return json({ sent: 0, message: "Nenhum canal de aviso ligado." });

  const { data: rows, error } = await db.from("notification_queue").select("id, channel, template, recipient, payload, attempts")
    .eq("status", "PENDENTE").lte("send_after", new Date().toISOString()).in("channel", channels).order("id").limit(30);
  if (error) throw error;
  const site = (Deno.env.get("SITE_URL") || "").replace(/\/$/, "");
  let sent = 0, failed = 0;
  for (const r of (rows ?? []) as Row[]) {
    const t = texts(r.template, r.payload, site);
    try {
      if (r.channel === "EMAIL") await sendEmail(r.recipient, t.subject, t.lines, t.detail);
      else await sendWhatsApp(r.recipient, r.template, [String(r.payload.name || "cliente"), String(r.payload.number || "-"), t.detail]);
      await db.from("notification_queue").update({ status: "ENVIADO", sent_at: new Date().toISOString(), attempts: r.attempts + 1, last_error: null }).eq("id", r.id);
      sent++;
    } catch (e) {
      const attempts = r.attempts + 1;
      await db.from("notification_queue").update({
        status: attempts >= 3 ? "ERRO" : "PENDENTE", attempts, last_error: String(e).slice(0, 500),
        send_after: new Date(Date.now() + attempts * 10 * 60000).toISOString(),
      }).eq("id", r.id);
      failed++;
    }
  }
  return json({ sent, failed });
}));
