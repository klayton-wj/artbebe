"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Plus, Sparkles, Trash2, X } from "lucide-react";
import { Btn as Button } from "@/components/erp/kit";
import { Alert, CheckField, SelectField, TextField } from "@/components/ui/field";
import { ProductImage } from "@/components/store/product-image";
import { Badge, Drawer, SectionHeader, Stat, centsToInput, inputToCents } from "./ui";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { callFunction, uploadImage } from "@/lib/functions";
import { maskCnpj, maskPhone } from "@/lib/validators/documents";
import { brl, cn, whatsappLink } from "@/lib/utils";

// ============================================================ Banners
type BannerRow = { id?: string; title: string; subtitle: string | null; cta_label: string | null; cta_href: string | null; image_url: string | null; side_image_url: string | null; theme: string; sort_order: number; active: boolean; dark_text: boolean };

export function Banners() {
  const [rows, setRows] = useState<BannerRow[]>([]);
  const [edit, setEdit] = useState<BannerRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    const { data, error } = await getSupabase().from("banners").select("*").order("sort_order");
    if (error) setError(friendlyError(error));
    setRows((data as BannerRow[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save() {
    if (!edit) return;
    setBusy("save"); setError(null);
    const { id, ...rest } = edit;
    const q = id ? getSupabase().from("banners").update(rest).eq("id", id) : getSupabase().from("banners").insert(rest);
    const { error } = await q;
    setBusy("");
    if (error) return setError(friendlyError(error));
    setEdit(null); load();
  }
  async function remove(id: string) {
    if (!confirm("Apagar este banner?")) return;
    await getSupabase().from("banners").delete().eq("id", id); load();
  }
  async function upload(field: "image_url" | "side_image_url", files: FileList | null) {
    if (!files?.[0] || !edit) return;
    setBusy(field);
    try { const path = await uploadImage("banners", files[0]); setEdit({ ...edit, [field]: path }); } catch (e) { setError(friendlyError(e)); }
    setBusy("");
  }
  async function aiText() {
    if (!edit) return;
    setBusy("ai"); setError(null);
    try {
      const img = edit.side_image_url || edit.image_url;
      const r = await callFunction<{ title: string; subtitle: string; cta_label: string }>("ai-assistente", {
        action: "banner", context: { assunto: edit.title || "promoção da loja", link: edit.cta_href },
        image_url: img ? (/^https?:/.test(img) ? img : `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/produtos/${img}`) : undefined,
      });
      setEdit({ ...edit, title: r.title || edit.title, subtitle: r.subtitle || edit.subtitle, cta_label: r.cta_label || edit.cta_label });
    } catch (e) { setError(friendlyError(e)); }
    setBusy("");
  }

  return (
    <div>
      <SectionHeader title="Banners da página inicial" text="Use foto de produto (fica numa moldura ao lado do texto) ou uma foto larga de ambiente (ocupa a tela toda).">
        <Button onClick={() => setEdit({ title: "", subtitle: "", cta_label: "Ver produtos", cta_href: "/produtos/", image_url: null, side_image_url: null, theme: "azul", sort_order: rows.length + 1, active: true, dark_text: true })}>
          <Plus className="size-4" aria-hidden /> Novo banner
        </Button>
      </SectionHeader>
      {error && <div className="mt-6"><Alert tone="error">{error}</Alert></div>}
      <ul className="mt-6 flex flex-col gap-2">
        {rows.map((b, i) => (
          <li key={b.id} className={cn("flex items-center gap-4 rounded-xl border border-linha bg-white p-3", !b.active && "opacity-60")}>
            <span className="size-16 shrink-0 overflow-hidden rounded-xl"><ProductImage src={b.side_image_url || b.image_url} alt="" seed={i} /></span>
            <span className="min-w-0 flex-1"><span className="block truncate font-bold">{b.title}</span><span className="block truncate text-sm text-tinta-soft">{b.subtitle}</span></span>
            {!b.active && <Badge>Desligado</Badge>}
            <Button variant="secondary" onClick={() => setEdit(b)}>Editar</Button>
            <button onClick={() => remove(b.id!)} aria-label="Apagar banner" className="text-erro"><Trash2 className="size-5" /></button>
          </li>
        ))}
      </ul>
      {edit && (
        <Drawer open onClose={() => setEdit(null)} title={edit.id ? "Editar banner" : "Novo banner"}
          footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={save} loading={busy === "save"}>Salvar banner</Button></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2 flex flex-wrap gap-4">
              {(["side_image_url", "image_url"] as const).map((field) => (
                <div key={field} className="flex flex-col gap-2">
                  <p className="text-sm font-bold">{field === "side_image_url" ? "Foto do produto (moldura)" : "Foto de fundo (tela cheia)"}</p>
                  <div className="relative h-32 w-44 overflow-hidden rounded-2xl ring-1 ring-tinta/10"><ProductImage src={edit[field]} alt="" /></div>
                  <div className="flex gap-3 text-sm font-bold">
                    <label className="cursor-pointer text-elefante-600 hover:underline">{busy === field ? "Enviando..." : "Enviar foto"}<input type="file" accept="image/*" className="sr-only" onChange={(e) => upload(field, e.target.files)} /></label>
                    {edit[field] && <button onClick={() => setEdit({ ...edit, [field]: null })} className="text-erro">Remover</button>}
                  </div>
                </div>
              ))}
            </div>
            <div className="sm:col-span-2"><Button variant="secondary" onClick={aiText} loading={busy === "ai"}><Sparkles className="size-4" aria-hidden /> Escrever textos com IA</Button></div>
            <TextField label="Título" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} className="sm:col-span-2" />
            <TextField label="Texto de apoio" value={edit.subtitle ?? ""} onChange={(e) => setEdit({ ...edit, subtitle: e.target.value })} className="sm:col-span-2" />
            <TextField label="Texto do botão" value={edit.cta_label ?? ""} onChange={(e) => setEdit({ ...edit, cta_label: e.target.value })} />
            <TextField label="Link do botão" value={edit.cta_href ?? ""} onChange={(e) => setEdit({ ...edit, cta_href: e.target.value })} hint="Ex.: /produto/kit-de-berco-em-linho/" />
            <SelectField label="Cor de fundo" value={edit.theme} onChange={(e) => setEdit({ ...edit, theme: e.target.value })}>
              <option value="azul">Azul bebê</option><option value="rosa">Rosa bebê</option><option value="linho">Linho</option><option value="branco">Branco</option>
            </SelectField>
            <TextField label="Ordem" inputMode="numeric" value={String(edit.sort_order)} onChange={(e) => setEdit({ ...edit, sort_order: Number(e.target.value) || 0 })} />
            <CheckField label="Banner ligado" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />
            <CheckField label="Texto escuro (desmarque se a foto de fundo for escura)" checked={edit.dark_text} onChange={(e) => setEdit({ ...edit, dark_text: e.target.checked })} />
          </div>
        </Drawer>
      )}
    </div>
  );
}

// ============================================================ Cupons
type Coupon = { id?: string; code: string; description: string | null; discount_type: string; discount_value: number; min_subtotal_cents: number; audience: string | null; max_uses: number | null; uses?: number; ends_at: string | null; active: boolean };
type AiCoupon = { code: string; description: string; discount_type: string; discount_value: number; min_subtotal_cents: number; audience: string | null; days_valid: number; reason: string };

export function Cupons() {
  const [rows, setRows] = useState<Coupon[]>([]);
  const [edit, setEdit] = useState<Coupon | null>(null);
  const [ideas, setIdeas] = useState<AiCoupon[]>([]);
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await getSupabase().from("coupons").select("*").order("created_at", { ascending: false });
    if (error) setError(friendlyError(error));
    setRows((data as Coupon[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function save(c: Coupon) {
    setBusy("save"); setError(null);
    const { id, uses: _u, ...rest } = c;
    const payload = { ...rest, code: rest.code.toUpperCase().replace(/\s+/g, ""), audience: rest.audience || null };
    const { error } = id ? await getSupabase().from("coupons").update(payload).eq("id", id) : await getSupabase().from("coupons").insert(payload);
    setBusy("");
    if (error) return setError(friendlyError(error).replace(/duplicate key.*/i, "Já existe um cupom com esse código."));
    setEdit(null); load();
  }
  async function suggest() {
    setBusy("ai"); setError(null);
    try { setIdeas((await callFunction<{ coupons: AiCoupon[] }>("ai-assistente", { action: "cupons", context: { objetivo: goal } })).coupons ?? []); }
    catch (e) { setError(friendlyError(e)); }
    setBusy("");
  }
  const fromIdea = (i: AiCoupon): Coupon => ({
    code: i.code, description: i.description, discount_type: i.discount_type, discount_value: i.discount_value,
    min_subtotal_cents: i.min_subtotal_cents, audience: i.audience === "null" ? null : i.audience, max_uses: null, active: true,
    ends_at: new Date(Date.now() + (i.days_valid || 30) * 86400000).toISOString(),
  });

  return (
    <div>
      <SectionHeader title="Cupons e promoções" text="Crie cupons manualmente ou peça ideias para a IA com base no seu catálogo.">
        <Button onClick={() => setEdit({ code: "", description: "", discount_type: "PERCENTUAL", discount_value: 10, min_subtotal_cents: 10000, audience: null, max_uses: null, ends_at: null, active: true })}>
          <Plus className="size-4" aria-hidden /> Novo cupom
        </Button>
      </SectionHeader>
      {error && <div className="mt-6"><Alert tone="error">{error}</Alert></div>}

      <div className="mt-6 rounded-xl bg-algodao-100 p-6">
        <p className="font-display text-2xl">Ideias de campanha com IA</p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <TextField label="Objetivo do mês" optional value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Ex.: vender mais kits de berço no Dia das Mães" className="flex-1" />
          <Button onClick={suggest} loading={busy === "ai"} className="bg-rosa hover:bg-rosa-escuro"><Sparkles className="size-4" aria-hidden /> Sugerir cupons</Button>
        </div>
        {ideas.length > 0 && (
          <ul className="mt-4 grid gap-3 md:grid-cols-3">
            {ideas.map((i) => (
              <li key={i.code} className="flex flex-col gap-2 rounded-xl border border-linha bg-white p-4">
                <p className="font-mono text-lg font-bold">{i.code}</p>
                <p className="text-[0.95rem]">{i.description}</p>
                <p className="text-sm text-tinta-soft">{i.reason}</p>
                <Button variant="secondary" onClick={() => setEdit(fromIdea(i))} className="mt-auto">Usar este cupom</Button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ul className="mt-6 flex flex-col gap-2">
        {rows.length === 0 && <li className="rounded-xl border border-linha bg-white p-6 text-tinta-soft">Nenhum cupom ainda.</li>}
        {rows.map((c) => (
          <li key={c.id} className={cn("flex flex-wrap items-center gap-4 rounded-xl border border-linha bg-white px-5 py-4", !c.active && "opacity-60")}>
            <span className="font-mono text-lg font-bold">{c.code}</span>
            <span className="flex-1 text-[0.95rem]">{c.discount_type === "PERCENTUAL" ? `${c.discount_value}% off` : c.discount_type === "VALOR_FIXO" ? `${brl(c.discount_value)} off` : "Frete grátis"} acima de {brl(c.min_subtotal_cents)} · usado {c.uses ?? 0}x</span>
            {c.audience && <Badge tone={c.audience === "ATACADO" ? "pink" : "info"}>{c.audience === "ATACADO" ? "Atacado" : "Varejo"}</Badge>}
            {c.ends_at && <Badge>até {new Date(c.ends_at).toLocaleDateString("pt-BR")}</Badge>}
            <Button variant="secondary" onClick={() => setEdit(c)}>Editar</Button>
          </li>
        ))}
      </ul>

      {edit && (
        <Drawer open onClose={() => setEdit(null)} title={edit.id ? "Editar cupom" : "Novo cupom"}
          footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={() => save(edit)} loading={busy === "save"}>Salvar cupom</Button></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Código" value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} />
            <SelectField label="Tipo" value={edit.discount_type} onChange={(e) => setEdit({ ...edit, discount_type: e.target.value })}>
              <option value="PERCENTUAL">Porcentagem</option><option value="VALOR_FIXO">Valor fixo</option><option value="FRETE_GRATIS">Frete grátis</option>
            </SelectField>
            {edit.discount_type !== "FRETE_GRATIS" && (
              <TextField label={edit.discount_type === "PERCENTUAL" ? "Desconto (%)" : "Desconto (R$)"} inputMode="decimal"
                value={edit.discount_type === "PERCENTUAL" ? String(edit.discount_value) : centsToInput(edit.discount_value)}
                onChange={(e) => setEdit({ ...edit, discount_value: edit.discount_type === "PERCENTUAL" ? Number(e.target.value) || 0 : inputToCents(e.target.value) ?? 0 })} />
            )}
            <TextField label="Compra mínima (R$)" inputMode="decimal" value={centsToInput(edit.min_subtotal_cents)} onChange={(e) => setEdit({ ...edit, min_subtotal_cents: inputToCents(e.target.value) ?? 0 })} />
            <SelectField label="Quem pode usar" value={edit.audience ?? ""} onChange={(e) => setEdit({ ...edit, audience: e.target.value || null })}>
              <option value="">Todos</option><option value="VAREJO">Só varejo</option><option value="ATACADO">Só revendedores</option>
            </SelectField>
            <TextField label="Válido até" type="date" value={edit.ends_at?.slice(0, 10) ?? ""} onChange={(e) => setEdit({ ...edit, ends_at: e.target.value ? new Date(e.target.value + "T23:59:59-03:00").toISOString() : null })} />
            <TextField label="Limite de usos" optional inputMode="numeric" value={edit.max_uses == null ? "" : String(edit.max_uses)} onChange={(e) => setEdit({ ...edit, max_uses: e.target.value ? Number(e.target.value) : null })} />
            <TextField label="Texto para o cliente" value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} className="sm:col-span-2" />
            <CheckField label="Cupom ativo" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />
          </div>
        </Drawer>
      )}
    </div>
  );
}

// ============================================================ Revendedores
type Pending = {
  id: string; full_name: string; email: string; phone: string | null; status: string; created_at: string;
  companies: { cnpj: string; legal_name: string; trade_name: string | null; business_type: string | null; instagram: string | null } | null;
};
const BUSINESS: Record<string, string> = { LOJA_FISICA: "Loja física", LOJA_ONLINE: "Loja online", REVENDEDORA: "Revendedora", MARKETPLACE: "Marketplaces", OUTRO: "Outro" };

export function Revendedores() {
  const [rows, setRows] = useState<Pending[]>([]);
  const [filter, setFilter] = useState<"EM_ANALISE" | "ATIVO">("EM_ANALISE");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await getSupabase().from("profiles")
      .select("id, full_name, email, phone, status, created_at, companies!companies_profile_id_fkey(cnpj, legal_name, trade_name, business_type, instagram)")
      .eq("customer_type", "ATACADO").eq("status", filter).order("created_at", { ascending: true });
    if (error) setError(friendlyError(error));
    setRows((data as unknown as Pending[]) ?? []);
  }, [filter]);
  useEffect(() => { load(); }, [load]);
  async function review(id: string, approve: boolean) {
    setBusyId(id); setError(null);
    const { error } = await getSupabase().rpc("review_wholesale_account", { p_profile_id: id, p_approve: approve });
    setBusyId(null);
    if (error) return setError(friendlyError(error));
    load();
  }
  return (
    <div>
      <SectionHeader title="Revendedores" text="Confira o CNPJ e libere o preço de atacado.">
        <div className="flex rounded-full bg-white p-1 text-sm font-bold" role="tablist">
          {(["EM_ANALISE", "ATIVO"] as const).map((f) => (
            <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)} className={cn("min-h-11 rounded-full px-4", filter === f ? "bg-tinta text-white" : "text-tinta-soft")}>
              {f === "EM_ANALISE" ? "Aguardando" : "Aprovados"}
            </button>
          ))}
        </div>
      </SectionHeader>
      {error && <div className="mt-6"><Alert tone="error">{error}</Alert></div>}
      <ul className="mt-8 flex flex-col gap-3">
        {rows.length === 0 && <li className="rounded-xl border border-linha bg-white p-6 text-tinta-soft">{filter === "EM_ANALISE" ? "Nenhum cadastro aguardando." : "Nenhum revendedor aprovado ainda."}</li>}
        {rows.map((r) => (
          <li key={r.id} className="grid gap-4 rounded-xl border border-linha bg-white p-5 md:grid-cols-[1fr_auto] md:items-center">
            <div>
              <p className="font-display text-lg">{r.companies?.trade_name || r.companies?.legal_name}</p>
              <p className="text-sm text-tinta-soft">{r.companies && maskCnpj(r.companies.cnpj)} · {r.companies?.legal_name}{r.companies?.business_type && ` · ${BUSINESS[r.companies.business_type]}`}</p>
              <p className="mt-1 text-sm">{r.full_name} · {r.email}
                {r.phone && <> · <a className="font-semibold text-elefante-600 hover:underline" target="_blank" rel="noreferrer" href={whatsappLink("Oi! Aqui é da Art Bebê, sobre seu cadastro de revenda.").replace(/wa\.me\/\d+/, `wa.me/55${r.phone}`)}>{maskPhone(r.phone)}</a></>}</p>
            </div>
            {filter === "EM_ANALISE" && (
              <div className="flex gap-2">
                <Button variant="secondary" loading={busyId === r.id} onClick={() => review(r.id, false)}><X className="size-4" aria-hidden /> Recusar</Button>
                <Button loading={busyId === r.id} onClick={() => review(r.id, true)}><BadgeCheck className="size-4" aria-hidden /> Aprovar</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ============================================================ Equipe
type Member = { id: string; full_name: string; email: string; role: string };
const ROLE_LABEL: Record<string, string> = { ADMIN: "Dono (acesso total)", ATENDIMENTO: "Atendimento (pedidos e clientes)", PRODUCAO: "Produção (fila e envio)" };

export function Equipe() {
  const [rows, setRows] = useState<Member[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("ATENDIMENTO");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data } = await getSupabase().from("profiles").select("id, full_name, email, role").neq("role", "CLIENTE").order("role");
    setRows((data as Member[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);
  async function give(e: string, r: string) {
    setBusy(true); setError(null); setOk(null);
    const { error } = await getSupabase().rpc("set_role_by_email", { p_email: e, p_role: r });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    setOk(r === "CLIENTE" ? "Acesso removido." : "Acesso liberado. A pessoa precisa sair e entrar de novo."); setEmail(""); load();
  }
  return (
    <div>
      <SectionHeader title="Equipe e acessos" text="O dono vê tudo. Atendimento e Produção entram direto na Central de Pedidos e não veem custos, configurações nem este painel." />
      {error && <div className="mt-6"><Alert tone="error">{error}</Alert></div>}
      {ok && <div className="mt-6"><Alert tone="ok">{ok}</Alert></div>}
      <div className="mt-6 grid gap-3 rounded-xl border border-linha bg-white p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <TextField label="E-mail da pessoa" type="email" value={email} onChange={(e) => setEmail(e.target.value)} hint="Ela precisa ter criado conta no site antes." />
        <SelectField label="Acesso" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="ATENDIMENTO">{ROLE_LABEL.ATENDIMENTO}</option><option value="PRODUCAO">{ROLE_LABEL.PRODUCAO}</option><option value="ADMIN">{ROLE_LABEL.ADMIN}</option>
        </SelectField>
        <Button onClick={() => give(email, role)} loading={busy} className="mb-6">Liberar acesso</Button>
      </div>
      <ul className="mt-6 flex flex-col gap-2">
        {rows.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-linha bg-white px-5 py-4">
            <span className="flex-1"><strong>{m.full_name}</strong><span className="block text-sm text-tinta-soft">{m.email}</span></span>
            <Badge tone={m.role === "ADMIN" ? "pink" : "info"}>{ROLE_LABEL[m.role] ?? m.role}</Badge>
            {m.role !== "ADMIN" && <button onClick={() => give(m.email, "CLIENTE")} className="text-sm font-bold text-erro hover:underline">Remover acesso</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ============================================================ Integrações
type IntegrationKey = "mercado_pago" | "melhor_envio" | "email" | "whatsapp" | "nfe" | "ia" | "marketplaces";
const INTEGRATIONS: { key: IntegrationKey; name: string; what: string; steps: string[] }[] = [
  { key: "mercado_pago", name: "Mercado Pago", what: "Pix, cartão em até 12x e boleto no site. O pedido muda para Pago sozinho.",
    steps: ["No Mercado Pago: Seu negócio → Configurações → Credenciais de produção → copie o Access Token.", "Supabase → Edge Functions → Secrets: MP_ACCESS_TOKEN e SITE_URL (endereço do site, sem barra no fim).", "Webhooks do Mercado Pago: aponte para a função mp-webhook e copie a assinatura secreta para MP_WEBHOOK_SECRET.", "Volte aqui e ligue \"Pagamento online\" em Configurações."] },
  { key: "melhor_envio", name: "Melhor Envio", what: "Frete no carrinho (Correios, Jadlog, Loggi) e etiquetas na Central de Pedidos.",
    steps: ["Crie a conta no Melhor Envio e gere um token em Integrações → Permissões de acesso.", "Secrets: MELHOR_ENVIO_TOKEN, MELHOR_ENVIO_CEP_ORIGEM e MELHOR_ENVIO_REMETENTE."] },
  { key: "email", name: "E-mails automáticos", what: "Pedido recebido, pagamento aprovado, enviado, avaliar e carrinho abandonado.",
    steps: ["Crie conta no Resend (grátis até 3 mil e-mails/mês) e confirme o domínio da loja.", "Secrets: RESEND_API_KEY e EMAIL_FROM (ex.: Art Bebê <pedidos@seudominio.com.br>).", "Ligue \"Avisos por e-mail\" em Configurações."] },
  { key: "whatsapp", name: "WhatsApp automático", what: "Os mesmos avisos pelo WhatsApp oficial (API da Meta).",
    steps: ["No Meta Business: WhatsApp → API → número da empresa. Copie o token permanente e o Phone number ID.", "Crie os 7 modelos com os nomes: pedido_recebido, pagamento_aprovado, pedido_pronto, pedido_enviado, avaliar, carrinho_abandonado, revenda_aprovada.", "Secrets: WHATSAPP_TOKEN e WHATSAPP_PHONE_ID. Ligue \"Avisos por WhatsApp\" em Configurações."] },
  { key: "nfe", name: "Nota fiscal (NF-e)", what: "Emite a nota do pedido com um toque na Central de Pedidos.",
    steps: ["Contrate a Focus NFe e envie o certificado A1 da empresa por lá.", "Secrets: FOCUS_NFE_TOKEN, FOCUS_NFE_CNPJ e FOCUS_NFE_AMBIENTE (homologacao para testar, producao para valer).", "Confira com o contador o NCM padrão e o CSOSN (Simples Nacional) em Configurações."] },
  { key: "ia", name: "Inteligência artificial (grátis)", what: "Análise de vendas, lucro e buscas; preenche produtos, banners e cupons. Recebe só dados de produto, nunca de clientes.",
    steps: ["Gemini: chave grátis em aistudio.google.com → secret GEMINI_API_KEY.", "Reserva 1 — Groq: chave grátis em console.groq.com → secret GROQ_API_KEY.", "Reserva 2 — OpenRouter: chave grátis em openrouter.ai → secret OPENROUTER_API_KEY.", "Com mais de uma chave, se uma IA estiver no limite do plano grátis, o sistema usa a próxima sozinho."] },
  { key: "marketplaces", name: "Mercado Livre, Shopee e Magalu", what: "Pedidos caem na Central com a aba de cada canal; estoque sincronizado.",
    steps: ["Use um integrador (Bling, Tiny ou Make) ligado às suas contas nos marketplaces.", "No integrador, configure o envio de pedidos para o endereço abaixo, com o cabeçalho x-integration-secret.", "Para estoque, o integrador consulta o mesmo endereço com action \"estoque\"."] },
];

export function Integracoes() {
  const [status, setStatus] = useState<Record<string, boolean> | null>(null);
  const [statusErr, setStatusErr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [open, setOpen] = useState<IntegrationKey | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    callFunction<{ status: Record<string, boolean> }>("integracoes", {}).then((r) => setStatus(r.status)).catch((e) => setStatusErr(friendlyError(e)));
  }, []);
  const endpoint = `${process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}/functions/v1/pedido-externo`;
  async function showSecret() {
    const { data, error } = await getSupabase().rpc("admin_integration_secret");
    if (error) return setStatusErr(friendlyError(error));
    setSecret(data as string);
  }
  const ok = (k: IntegrationKey) => k === "marketplaces" ? null : status ? !!status[k] : null;
  return (
    <div>
      <SectionHeader title="Integrações" text="O site já está pronto para cada uma. Falta só a conta e a chave; as chaves ficam guardadas no Supabase, nunca aqui no navegador." />
      {statusErr && <div className="mt-6"><Alert tone="error">{statusErr}</Alert></div>}
      <ul className="mt-8 grid gap-3 md:grid-cols-2">
        {INTEGRATIONS.map((i) => {
          const s = ok(i.key);
          return (
            <li key={i.key} className="flex flex-col gap-2 rounded-xl border border-linha bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <p className="font-display text-xl">{i.name}</p>
                {s === null ? <Badge tone="info">Via integrador</Badge> : s ? <Badge tone="ok">Conectado</Badge> : <Badge tone="warn">Falta a chave</Badge>}
              </div>
              <p>{i.what}</p>
              {i.key === "nfe" && status?.nfe && !status.nfe_producao && <p className="text-sm font-bold text-[#8a5a00]">Em homologação: as notas ainda não valem.</p>}
              <button onClick={() => setOpen(open === i.key ? null : i.key)} aria-expanded={open === i.key} className="mt-1 min-h-11 self-start font-bold text-elefante-600 underline-offset-4 hover:underline">
                {open === i.key ? "Esconder passo a passo" : "Como ligar"}
              </button>
              {open === i.key && (
                <ol className="ml-5 list-decimal space-y-1.5 text-[0.95rem]">{i.steps.map((st) => <li key={st}>{st}</li>)}</ol>
              )}
              {i.key === "marketplaces" && open === i.key && (
                <div className="mt-2 flex flex-col gap-2 rounded-2xl bg-nevoa p-4 text-sm">
                  <p className="font-bold">Endereço para o integrador</p>
                  <code className="break-all rounded-xl bg-white p-2">{endpoint}</code>
                  <p className="font-bold">Segredo (x-integration-secret)</p>
                  {secret ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="break-all rounded-xl bg-white p-2">{secret}</code>
                      <Button variant="secondary" onClick={() => { navigator.clipboard.writeText(secret); setCopied(true); }}>{copied ? "Copiado" : "Copiar"}</Button>
                    </div>
                  ) : <Button variant="secondary" onClick={showSecret}>Mostrar segredo</Button>}
                  <p className="text-tinta-soft">Cole só no integrador. Não mande por WhatsApp ou e-mail.</p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ============================================================ Configurações
type Settings = {
  wholesale_min_first_order_cents: number; wholesale_min_reorder_cents: number; wholesale_auto_approve: boolean; site_handling_business_days: number;
  whatsapp_number: string | null; pickup_enabled: boolean; pickup_address: string | null; free_shipping_min_cents: number | null;
  payments_online_enabled: boolean; max_installments: number;
  notify_email_enabled: boolean; notify_whatsapp_enabled: boolean; abandoned_cart_hours: number; review_request_days: number;
  ga4_id: string | null; meta_pixel_id: string | null; nfe_enabled: boolean; nfe_auto_on_paid: boolean; default_ncm: string | null;
  company_legal_name: string | null; company_cnpj: string | null; company_ie: string | null; company_address: string | null; company_email: string | null; catalog_payment_text: string | null;
};
function Group({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-linha bg-white p-5 sm:p-6">
      <h2 className="text-2xl">{title}</h2>{text && <p className="mt-1 text-sm text-tinta-soft">{text}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}
export function Configuracoes() {
  const [s, setS] = useState<Settings | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { getSupabase().from("settings").select("*").single().then(({ data }) => setS(data as Settings)); }, []);
  if (!s) return <SectionHeader title="Configurações" />;
  const set = (patch: Partial<Settings>) => setS({ ...s, ...patch });
  async function save() {
    setBusy(true); setMsg(null);
    const { error } = await getSupabase().from("settings").update(s!).eq("id", true);
    setBusy(false);
    setMsg(error ? { tone: "error", text: friendlyError(error) } : { tone: "ok", text: "Configurações salvas." });
  }
  return (
    <div>
      <SectionHeader title="Configurações da loja" text="O que estiver desligado aqui não aparece para o cliente." />
      {msg && <div className="mt-6"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <div className="mt-8 flex max-w-3xl flex-col gap-4">
        <DemoData />
        <Group title="Dados da empresa" text="Aparecem no catálogo de revenda, nos documentos impressos e no rodapé.">
          <TextField label="Razão social" optional value={s.company_legal_name ?? ""} onChange={(e) => set({ company_legal_name: e.target.value || null })} />
          <TextField label="CNPJ" optional value={s.company_cnpj ?? ""} onChange={(e) => set({ company_cnpj: e.target.value || null })} />
          <TextField label="Inscrição estadual" optional value={s.company_ie ?? ""} onChange={(e) => set({ company_ie: e.target.value || null })} />
          <TextField label="E-mail comercial" optional type="email" value={s.company_email ?? ""} onChange={(e) => set({ company_email: e.target.value || null })} />
          <TextField label="Endereço da fábrica" optional value={s.company_address ?? ""} onChange={(e) => set({ company_address: e.target.value || null })} className="sm:col-span-2" />
          <TextField label="Formas de pagamento no catálogo" optional value={s.catalog_payment_text ?? ""} onChange={(e) => set({ catalog_payment_text: e.target.value || null })} className="sm:col-span-2"
            hint="Ex.: Pix com 5% de desconto, cartão em até 3x sem juros, boleto para revendedoras com cadastro" />
        </Group>
        <Group title="Loja e entrega">
          <TextField label="WhatsApp da loja" inputMode="numeric" value={s.whatsapp_number ?? ""} onChange={(e) => set({ whatsapp_number: e.target.value.replace(/\D/g, "") })} hint="Com 55 e DDD" />
          <TextField label="Prazo para postar (dias úteis)" inputMode="numeric" value={String(s.site_handling_business_days)} onChange={(e) => set({ site_handling_business_days: Number(e.target.value) || 0 })} hint="Peças sob encomenda somam os dias de produção" />
          <TextField label="Frete grátis a partir de (R$)" optional inputMode="decimal" value={centsToInput(s.free_shipping_min_cents)} onChange={(e) => set({ free_shipping_min_cents: inputToCents(e.target.value) })} hint="Vazio = sem frete grátis" />
          <TextField label="Endereço para retirada" optional value={s.pickup_address ?? ""} onChange={(e) => set({ pickup_address: e.target.value })} />
          <CheckField label="Permitir retirada na fábrica" checked={s.pickup_enabled} onChange={(e) => set({ pickup_enabled: e.target.checked })} />
        </Group>
        <Group title="Atacado">
          <TextField label="Pedido mínimo — 1ª compra (R$)" inputMode="decimal" value={centsToInput(s.wholesale_min_first_order_cents)} onChange={(e) => set({ wholesale_min_first_order_cents: inputToCents(e.target.value) ?? 0 })} />
          <TextField label="Pedido mínimo — recompra (R$)" inputMode="decimal" value={centsToInput(s.wholesale_min_reorder_cents)} onChange={(e) => set({ wholesale_min_reorder_cents: inputToCents(e.target.value) ?? 0 })} />
          <CheckField label="Aprovar revendedor automaticamente" checked={s.wholesale_auto_approve} onChange={(e) => set({ wholesale_auto_approve: e.target.checked })} />
        </Group>
        <Group title="Pagamento online" text="Ligue só depois de colocar a chave do Mercado Pago (veja Integrações).">
          <CheckField label="Pagamento online no site (Mercado Pago)" checked={s.payments_online_enabled} onChange={(e) => set({ payments_online_enabled: e.target.checked })} />
          <SelectField label="Parcelar em até" value={String(s.max_installments)} onChange={(e) => set({ max_installments: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 10, 12].map((n) => <option key={n} value={n}>{n === 1 ? "À vista" : `${n}x`}</option>)}
          </SelectField>
        </Group>
        <Group title="Avisos automáticos" text="Mensagens ao cliente quando o pedido muda. Precisam das chaves de e-mail ou WhatsApp.">
          <CheckField label="Avisos por e-mail" checked={s.notify_email_enabled} onChange={(e) => set({ notify_email_enabled: e.target.checked })} />
          <CheckField label="Avisos por WhatsApp" checked={s.notify_whatsapp_enabled} onChange={(e) => set({ notify_whatsapp_enabled: e.target.checked })} />
          <TextField label="Lembrar carrinho abandonado depois de (horas)" inputMode="numeric" value={String(s.abandoned_cart_hours)} onChange={(e) => set({ abandoned_cart_hours: Number(e.target.value) || 0 })} hint="0 = não lembrar" />
          <TextField label="Pedir avaliação depois da entrega (dias)" inputMode="numeric" value={String(s.review_request_days)} onChange={(e) => set({ review_request_days: Number(e.target.value) || 0 })} />
        </Group>
        <Group title="Nota fiscal">
          <CheckField label="Emissão de NF-e ligada" checked={s.nfe_enabled} onChange={(e) => set({ nfe_enabled: e.target.checked })} />
          <TextField label="NCM padrão" inputMode="numeric" value={s.default_ncm ?? ""} onChange={(e) => set({ default_ncm: e.target.value.replace(/\D/g, "").slice(0, 8) })} hint="Confirme com o contador. Cada produto pode ter o seu." />
        </Group>
        <Group title="Medição e anúncios" text="Só são ligados depois que o visitante aceita o aviso de cookies.">
          <TextField label="Google Analytics 4 (ID)" optional placeholder="G-XXXXXXXXXX" value={s.ga4_id ?? ""} onChange={(e) => set({ ga4_id: e.target.value.trim().toUpperCase() || null })} />
          <TextField label="Pixel da Meta (ID)" optional inputMode="numeric" value={s.meta_pixel_id ?? ""} onChange={(e) => set({ meta_pixel_id: e.target.value.replace(/\D/g, "") || null })} />
          <p className="text-sm sm:col-span-2">Feed de produtos para Google Shopping e catálogo do Instagram: <code className="break-all rounded bg-nevoa px-1.5 py-0.5">{typeof window !== "undefined" ? `${window.location.origin}${process.env.NEXT_PUBLIC_BASE_PATH || ""}/feeds/google.xml` : "/feeds/google.xml"}</code></p>
        </Group>
        <div className="sticky bottom-3 z-10"><Button onClick={save} loading={busy} className="w-full shadow-lg sm:w-auto">Salvar configurações</Button></div>
      </div>
    </div>
  );
}

/** Dados de demonstração: carregam pedidos, estoque, financeiro e buscas de exemplo para apresentar o sistema, e saem inteiros com um clique. */
function DemoData() {
  const [st, setSt] = useState<{ loaded: boolean; orders: number; accounts: number } | null>(null);
  const [busy, setBusy] = useState<"" | "carregar" | "apagar">("");
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const load = useCallback(() => { getSupabase().rpc("admin_demo_status").then(({ data }) => setSt(data as typeof st)); }, []);
  useEffect(load, [load]);

  async function seed() {
    setBusy("carregar"); setMsg(null);
    try {
      await callFunction("apresentacao", { acao: "contas" });
      const { error } = await getSupabase().rpc("admin_seed_demo");
      if (error) throw error;
      setMsg({ tone: "ok", text: "Demonstração carregada. Os pedidos, o estoque e o financeiro de exemplo já aparecem no sistema." });
    } catch (e) { setMsg({ tone: "error", text: friendlyError(e) }); }
    setBusy(""); load();
  }
  async function remove() {
    setBusy("apagar"); setMsg(null); setAsk(false);
    const { error } = await getSupabase().rpc("admin_remove_demo_data");
    setBusy("");
    setMsg(error ? { tone: "error", text: friendlyError(error) } : { tone: "ok", text: "Demonstração apagada. O sistema voltou a ter só os dados reais." });
    load();
  }

  return (
    <section className={cn("rounded-xl border p-5 sm:p-6", st?.loaded ? "border-sol bg-sol-100" : "border-linha bg-white")}>
      <h2 className="text-2xl">Dados de demonstração</h2>
      <p className="mt-1 text-sm text-tinta-soft">
        Para apresentar o sistema: carrega pedidos, clientes, estoque, contas e buscas de exemplo. Tudo fica marcado e sai inteiro no botão de apagar,
        sem mexer nos dados reais. As contas de exemplo usam e-mails que nunca recebem mensagem.
      </p>
      {st?.loaded && <p className="mt-3 font-bold">Carregada agora: {st.orders} pedidos e {st.accounts} contas de exemplo.</p>}
      {msg && <div className="mt-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!st?.loaded && <Button onClick={seed} loading={busy === "carregar"}>Carregar demonstração</Button>}
        {st?.loaded && !ask && <Button variant="secondary" onClick={() => setAsk(true)}>Apagar demonstração</Button>}
        {ask && (
          <>
            <span className="text-sm font-bold">Apagar todos os dados de exemplo?</span>
            <Button variant="danger" onClick={remove} loading={busy === "apagar"}>Sim, apagar</Button>
            <Button variant="secondary" onClick={() => setAsk(false)}>Não</Button>
          </>
        )}
      </div>
    </section>
  );
}
