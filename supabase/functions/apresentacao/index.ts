// Apresentação do sistema: contas de demonstração e sessões de uso único para o robô que tira os prints.
// - { "acao": "contas" }    cria/atualiza as contas @demo.artbebe.invalid (dono logado no painel OU segredo do cron)
// - { "acao": "sessao", "codigo": "..." }  troca um código de uso único (Vault "apresentacao_codigo") por sessões
//                           das contas demo: dono, cliente de varejo e revendedor. O código vale uma vez e expira.
// - { "acao": "encerrar" }  encerra as sessões e bloqueia o dono de demonstração (segredo do cron)
// As senhas são aleatórias e nunca saem daqui. O domínio .invalid nunca recebe e-mail.
import { createClient } from "npm:@supabase/supabase-js@2";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const DOMAIN = "@demo.artbebe.invalid";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

type Acc = { key: string; name: string; type: "VAREJO" | "ATACADO"; role?: "ADMIN"; status?: "ATIVO" | "EM_ANALISE"; cpf?: string; phone: string;
  company?: { cnpj: string; legal_name: string; trade_name: string; responsible: string; business_type: string };
  address?: { street: string; number: string; district: string; city: string; state: string; cep: string } };

const ACCOUNTS: Acc[] = [
  { key: "apresentacao", name: "Equipe Art Bebê", type: "VAREJO", role: "ADMIN", phone: "11900000000" },
  { key: "juliana", name: "Juliana Martins", type: "VAREJO", cpf: "52998224725", phone: "11987650001",
    address: { street: "Rua Domingos de Morais", number: "1200", district: "Vila Mariana", city: "São Paulo", state: "SP", cep: "04010100" } },
  { key: "mariana", name: "Mariana Souza", type: "VAREJO", cpf: "11144477735", phone: "19987650002" },
  { key: "camila", name: "Camila Ribeiro", type: "VAREJO", cpf: "39053344705", phone: "31987650003" },
  { key: "patricia", name: "Patrícia Lima", type: "VAREJO", cpf: "71428793860", phone: "41987650004" },
  { key: "fernanda", name: "Fernanda Alves", type: "VAREJO", cpf: "87748248800", phone: "21987650005" },
  { key: "renata", name: "Renata Gomes", type: "VAREJO", cpf: "25634428777", phone: "13987650006" },
  { key: "revenda", name: "Bruna Costa", type: "ATACADO", status: "ATIVO", phone: "16987650007",
    company: { cnpj: "12345678000195", legal_name: "Bebê & Cia Enxovais Ltda", trade_name: "Bebê & Cia", responsible: "Bruna Costa", business_type: "LOJA_FISICA" },
    address: { street: "Rua General Osório", number: "95", district: "Centro", city: "Ribeirão Preto", state: "SP", cep: "14010000" } },
  { key: "loja", name: "Carla Mendes", type: "ATACADO", status: "EM_ANALISE", phone: "15987650008",
    company: { cnpj: "11444777000161", legal_name: "Lojinha Doce Ninar ME", trade_name: "Doce Ninar", responsible: "Carla Mendes", business_type: "LOJA_ONLINE" } },
];

const randomPassword = () => crypto.randomUUID() + crypto.randomUUID();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });
  const body = await req.json().catch(() => ({}));
  const acao = body?.acao;

  const { data: cron } = await admin.rpc("internal_secret", { p_name: "cron_secret" });
  const viaCron = !!cron && req.headers.get("x-cron-secret") === cron;

  async function isOwner() {
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return false;
    const user = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: u } = await user.auth.getUser();
    if (!u?.user) return false;
    const { data: p } = await admin.from("profiles").select("role, status").eq("id", u.user.id).maybeSingle();
    return p?.role === "ADMIN" && p?.status !== "BLOQUEADO" && !u.user.email?.endsWith(DOMAIN);
  }

  if (acao === "contas") {
    if (!viaCron && !(await isOwner())) return json({ error: "Só o dono pode criar as contas de demonstração." }, 403);
    const out: Record<string, string> = {};
    for (const a of ACCOUNTS) {
      const email = a.key + DOMAIN;
      let id: string | undefined;
      const c = await admin.auth.admin.createUser({ email, password: randomPassword(), email_confirm: true, user_metadata: { full_name: a.name } });
      id = c.data.user?.id;
      if (!id) {
        const { data: p } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
        id = p?.id;
      }
      if (!id) return json({ error: `Não foi possível criar ${email}: ${c.error?.message ?? "erro"}` }, 500);
      await admin.from("profiles").update({
        full_name: a.name, customer_type: a.type, role: a.role ?? "CLIENTE", status: a.status ?? "ATIVO", phone: a.phone,
        accepts_whatsapp: true, terms_accepted_at: new Date().toISOString(), privacy_version: "demo",
      }).eq("id", id);
      if (a.cpf) await admin.from("profiles").update({ cpf: a.cpf }).eq("id", id); // se o CPF já existir em outra conta, segue sem ele
      if (a.company) {
        const { count: has } = await admin.from("companies").select("id", { count: "exact", head: true }).eq("profile_id", id);
        if (!has) await admin.from("companies").insert({
          profile_id: id, cnpj: a.company.cnpj, legal_name: a.company.legal_name, trade_name: a.company.trade_name, responsible_name: a.company.responsible,
          business_type: a.company.business_type, state_registration_exempt: true, approved_at: a.status === "ATIVO" ? new Date().toISOString() : null,
        });
      }
      if (a.address) {
        const { count } = await admin.from("addresses").select("id", { count: "exact", head: true }).eq("profile_id", id);
        if (!count) await admin.from("addresses").insert({ profile_id: id, label: "Entrega", recipient_name: a.name, is_default: true, ...a.address });
      }
      out[a.key] = id;
    }
    return json({ ok: true, contas: Object.keys(out).length });
  }

  if (acao === "sessao") {
    const codigo = String(body?.codigo ?? "");
    const { data: ok } = await admin.rpc("consume_presentation_code", { p_code: codigo });
    if (ok !== true) return json({ error: "Código inválido, expirado ou já usado." }, 403);
    const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
    const sessions: Record<string, unknown> = {};
    for (const key of ["apresentacao", "juliana", "revenda"]) {
      const email = key + DOMAIN;
      await admin.from("profiles").update({ status: "ATIVO" }).eq("email", email);
      const { data: link, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
      if (error || !link?.properties?.hashed_token) return json({ error: `Sessão de ${key}: ${error?.message ?? "sem link"}` }, 500);
      const { data: v, error: e2 } = await anon.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
      if (e2 || !v.session) return json({ error: `Sessão de ${key}: ${e2?.message ?? "sem sessão"}` }, 500);
      sessions[key] = v.session;
    }
    return json({ ok: true, sessions });
  }

  if (acao === "encerrar") {
    if (!viaCron) return json({ error: "Não autorizado" }, 401);
    await admin.rpc("end_demo_sessions");
    await admin.from("profiles").update({ status: "BLOQUEADO" }).eq("email", "apresentacao" + DOMAIN);
    return json({ ok: true });
  }

  return json({ error: "Ação desconhecida" }, 400);
});
