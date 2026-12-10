"use client";
import { EmailCodeVerify } from "@/components/auth/email-code";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";
import { ArrowLeft, Building2, Check, Gift, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, CheckField, SelectField, TextField } from "@/components/ui/field";
import { PasswordField, passwordScore } from "@/components/ui/password-field";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { lookupCep, lookupCnpj } from "@/lib/brasil-api";
import {
  UFS, isValidCnpj, isValidCpf, isValidPhone, maskCep, maskCnpj, maskCpf, maskPhone, normalizeCnpj, onlyDigits,
} from "@/lib/validators/documents";
import { appUrl, cn } from "@/lib/utils";

type AccountType = "VAREJO" | "ATACADO";

const PRIVACY_VERSION = "2026-12";

const initial = {
  // PF
  full_name: "", cpf: "", birth_date: "", baby_due_date: "",
  // PJ
  cnpj: "", legal_name: "", trade_name: "", state_registration: "", ie_exempt: false,
  business_type: "", instagram: "", responsible_name: "", responsible_cpf: "",
  // contato e acesso
  phone: "", email: "", password: "", password_confirm: "",
  accepts_whatsapp: true, accepts_marketing: false, terms: false,
  // endereço
  cep: "", street: "", number: "", complement: "", district: "", city: "", state: "", reference: "",
};
type Data = typeof initial;
type Errors = Partial<Record<keyof Data, string>>;

// ---------------------------------------------------------------------------
// Validação por etapa
// ---------------------------------------------------------------------------
const req = (msg: string) => z.string().trim().min(1, msg);

const isAdult = (v: string) => {
  const d = new Date(v + "T12:00:00");
  if (Number.isNaN(d.getTime())) return false;
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - 18);
  return d <= limit && d.getFullYear() > 1900;
};

const addressSchema = z.object({
  cep: z.string().refine((v) => onlyDigits(v).length === 8, "CEP com 8 dígitos"),
  street: req("Informe a rua"),
  number: req("Informe o número (ou S/N)"),
  district: req("Informe o bairro"),
  city: req("Informe a cidade"),
  state: z.string().refine((v) => (UFS as readonly string[]).includes(v), "Escolha o estado"),
});

const accessSchema = z
  .object({
    email: z.string().trim().email("Digite um e-mail válido"),
    password: z.string().min(8, "Mínimo de 8 caracteres").refine((v) => passwordScore(v) >= 2, "Misture letras, números ou símbolos"),
    password_confirm: z.string(),
    terms: z.literal(true, { error: "Aceite os termos para continuar" }),
  })
  .refine((d) => d.password === d.password_confirm, { path: ["password_confirm"], message: "As senhas não conferem" });

const steps: Record<AccountType, { title: string; schema: z.ZodType }[]> = {
  VAREJO: [
    {
      title: "Seus dados",
      schema: z.object({
        full_name: z.string().trim().refine((v) => v.split(/\s+/).length >= 2, "Digite nome e sobrenome"),
        cpf: z.string().refine(isValidCpf, "CPF inválido"),
        birth_date: z.string().min(1, "Informe a data de nascimento").refine(isAdult, "Cadastro para maiores de 18 anos"),
        phone: z.string().refine(isValidPhone, "Celular com DDD"),
      }),
    },
    { title: "Endereço", schema: addressSchema },
    { title: "Acesso", schema: accessSchema },
  ],
  ATACADO: [
    {
      title: "Empresa",
      schema: z
        .object({
          cnpj: z.string().refine(isValidCnpj, "CNPJ inválido"),
          legal_name: req("Informe a razão social"),
          business_type: req("Escolha como você vende"),
          state_registration: z.string(),
          ie_exempt: z.boolean(),
        })
        .refine((d) => d.ie_exempt || d.state_registration.trim().length > 0, {
          path: ["state_registration"], message: "Informe a inscrição estadual ou marque Isento",
        }),
    },
    { title: "Endereço de entrega", schema: addressSchema },
    {
      title: "Responsável e acesso",
      schema: z
        .object({
          responsible_name: z.string().trim().refine((v) => v.split(/\s+/).length >= 2, "Nome e sobrenome do responsável"),
          responsible_cpf: z.string().refine((v) => !onlyDigits(v) || isValidCpf(v), "CPF inválido"),
          phone: z.string().refine(isValidPhone, "WhatsApp com DDD"),
        })
        .and(accessSchema),
    },
  ],
};

function validate(schema: z.ZodType, data: Data): Errors {
  const r = schema.safeParse(data);
  if (r.success) return {};
  const errs: Errors = {};
  for (const issue of r.error.issues) {
    const key = issue.path[0] as keyof Data;
    if (key && !errs[key]) errs[key] = issue.message;
  }
  return errs;
}

// ---------------------------------------------------------------------------
// Componente
// ---------------------------------------------------------------------------
export function SignupForm() {
  const [type, setType] = useState<AccountType | null>(null);
  const [step, setStep] = useState(0);
  const [data, setData] = useState<Data>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cepBusy, setCepBusy] = useState(false);
  const [cnpjInfo, setCnpjInfo] = useState<{ status: string } | null>(null);
  const [done, setDone] = useState<{ email: string; needsConfirm: boolean } | null>(null);

  const set = <K extends keyof Data>(key: K, value: Data[K]) => {
    setData((d) => ({ ...d, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  async function fillCep(cep: string) {
    if (onlyDigits(cep).length !== 8) return;
    setCepBusy(true);
    const r = await lookupCep(cep);
    setCepBusy(false);
    if (!r) return setErrors((e) => ({ ...e, cep: "CEP não encontrado. Preencha o endereço manualmente." }));
    setData((d) => ({ ...d, street: r.street || d.street, district: r.district || d.district, city: r.city, state: r.state }));
  }

  async function fillCnpj(cnpj: string) {
    if (!isValidCnpj(cnpj)) return;
    const r = await lookupCnpj(cnpj);
    if (!r) return; // consulta indisponível ou CNPJ novo: segue no manual
    setCnpjInfo({ status: r.status });
    setData((d) => ({
      ...d,
      legal_name: r.legalName || d.legal_name,
      trade_name: r.tradeName || d.trade_name,
      cep: r.cep ? maskCep(r.cep) : d.cep,
      street: r.street || d.street,
      number: r.number || d.number,
      complement: r.complement || d.complement,
      district: r.district || d.district,
      city: r.city || d.city,
      state: r.state || d.state,
      phone: d.phone || (r.phone ? maskPhone(r.phone) : ""),
    }));
  }

  async function documentAvailable(doc: string): Promise<boolean> {
    if (!isSupabaseConfigured) return true;
    const { data: res, error } = await getSupabase().rpc("check_document", { p_document: doc });
    if (error) return true; // o banco valida de novo no cadastro
    return res !== "JA_CADASTRADO";
  }

  async function next(e: FormEvent) {
    e.preventDefault();
    if (!type) return;
    setFormError(null);
    const errs = validate(steps[type][step].schema, data);
    setErrors(errs);
    if (Object.keys(errs).length) {
      document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
      return;
    }
    if (step === 0) {
      setBusy(true);
      const doc = type === "VAREJO" ? data.cpf : data.cnpj;
      const ok = await documentAvailable(doc);
      setBusy(false);
      if (!ok) {
        const key = type === "VAREJO" ? "cpf" : "cnpj";
        setErrors({ [key]: `Este ${type === "VAREJO" ? "CPF" : "CNPJ"} já tem cadastro. Entre com seu e-mail ou recupere a senha.` });
        return;
      }
    }
    if (step < 2) {
      setStep(step + 1);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    await submit();
  }

  async function submit() {
    if (!type) return;
    if (!isSupabaseConfigured) {
      setFormError("Cadastro indisponível no modo demonstração (Supabase não configurado).");
      return;
    }
    setBusy(true);
    const address = {
      recipient_name: type === "VAREJO" ? data.full_name : data.trade_name || data.legal_name,
      cep: onlyDigits(data.cep), street: data.street, number: data.number, complement: data.complement,
      district: data.district, city: data.city, state: data.state, reference: data.reference,
    };
    const meta =
      type === "VAREJO"
        ? {
            signup_source: "site", customer_type: "VAREJO", full_name: data.full_name.trim(),
            cpf: onlyDigits(data.cpf), birth_date: data.birth_date, phone: onlyDigits(data.phone),
            baby_due_date: data.baby_due_date || null,
            accepts_whatsapp: data.accepts_whatsapp, accepts_marketing: data.accepts_marketing,
            terms_accepted: true, privacy_version: PRIVACY_VERSION, address,
          }
        : {
            signup_source: "site", customer_type: "ATACADO", full_name: data.responsible_name.trim(),
            phone: onlyDigits(data.phone),
            accepts_whatsapp: data.accepts_whatsapp, accepts_marketing: data.accepts_marketing,
            terms_accepted: true, privacy_version: PRIVACY_VERSION, address,
            company: {
              cnpj: normalizeCnpj(data.cnpj), legal_name: data.legal_name.trim(), trade_name: data.trade_name.trim(),
              state_registration: data.ie_exempt ? "" : data.state_registration.trim(),
              state_registration_exempt: data.ie_exempt, business_type: data.business_type,
              instagram: data.instagram.trim(), responsible_cpf: onlyDigits(data.responsible_cpf),
            },
          };
    try {
      const { data: res, error } = await getSupabase().auth.signUp({
        email: data.email.trim(),
        password: data.password,
        options: { data: meta, emailRedirectTo: appUrl("/entrar/?confirmado=1") },
      });
      if (error) throw error;
      setDone({ email: data.email.trim(), needsConfirm: !res.session });
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  }

  // ------------------------------------------------------------- telas
  if (done?.needsConfirm) return <EmailCodeVerify email={done.email} onVerified={() => setDone({ email: done.email, needsConfirm: false })} />;
  if (done) return <SuccessPanel type={type!} email={done.email} needsConfirm={false} />;

  if (!type) {
    return (
      <div className="flex flex-col gap-4">
        <TypeTile
          icon={<Gift className="size-6" aria-hidden />}
          title="Comprar para mim ou de presente"
          text="Cadastro com CPF. Enxoval, kits e peças com o nome do bebê bordado."
          tone="azul"
          onClick={() => { setType("VAREJO"); setStep(0); }}
        />
        <TypeTile
          icon={<Building2 className="size-6" aria-hidden />}
          title="Revender na minha loja"
          text="Cadastro com CNPJ. Preço de fábrica a partir de R$ 500 no primeiro pedido."
          tone="rosa"
          onClick={() => { setType("ATACADO"); setStep(0); }}
        />
        <p className="mt-2 text-center text-[0.95rem] text-tinta-soft">
          Já tem conta? <Link href="/entrar/" className="font-bold text-tinta hover:underline">Entrar</Link>
        </p>
      </div>
    );
  }

  const flow = steps[type];
  const err = (k: keyof Data) => errors[k];

  return (
    <form onSubmit={next} noValidate className="flex flex-col gap-6">
      <Stepper titles={flow.map((s) => s.title)} current={step} />

      {formError && <Alert tone="error">{formError}</Alert>}

      {/* ---------------- VAREJO / etapa 1 ---------------- */}
      {type === "VAREJO" && step === 0 && (
        <Fields>
          <TextField label="Nome completo" autoComplete="name" value={data.full_name} onChange={(e) => set("full_name", e.target.value)} error={err("full_name")} className="sm:col-span-2" />
          <TextField label="CPF" inputMode="numeric" autoComplete="off" placeholder="000.000.000-00" value={data.cpf} onChange={(e) => set("cpf", maskCpf(e.target.value))} error={err("cpf")} />
          <TextField label="Data de nascimento" type="date" autoComplete="bday" value={data.birth_date} onChange={(e) => set("birth_date", e.target.value)} error={err("birth_date")} />
          <TextField label="Celular (WhatsApp)" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(11) 90000-0000" value={data.phone} onChange={(e) => set("phone", maskPhone(e.target.value))} error={err("phone")} className="sm:col-span-2" hint="Usamos para avisar sobre o pedido e confirmar o bordado." />
        </Fields>
      )}

      {/* ---------------- ATACADO / etapa 1 ---------------- */}
      {type === "ATACADO" && step === 0 && (
        <Fields>
          <TextField label="CNPJ" autoComplete="off" placeholder="00.000.000/0000-00" value={data.cnpj}
            onChange={(e) => { const v = maskCnpj(e.target.value); set("cnpj", v); setCnpjInfo(null); if (isValidCnpj(v)) fillCnpj(v); }}
            error={err("cnpj")} className="sm:col-span-2"
            hint={cnpjInfo ? (
              <span className={cnpjInfo.status && cnpjInfo.status !== "ATIVA" ? "font-semibold text-erro" : "inline-flex items-center gap-1 text-ok"}>
                {cnpjInfo.status === "ATIVA" ? <><Check className="size-4" aria-hidden /> Situação na Receita: ativa. Conferimos os dados abaixo.</> : `Situação na Receita: ${cnpjInfo.status || "não informada"}. Nossa equipe vai conferir.`}
              </span>
            ) : "Preenchemos os dados da empresa automaticamente quando possível."}
          />
          <TextField label="Razão social" value={data.legal_name} onChange={(e) => set("legal_name", e.target.value)} error={err("legal_name")} className="sm:col-span-2" />
          <TextField label="Nome fantasia" optional value={data.trade_name} onChange={(e) => set("trade_name", e.target.value)} />
          <SelectField label="Como você vende?" value={data.business_type} onChange={(e) => set("business_type", e.target.value)} error={err("business_type")}>
            <option value="">Escolha</option>
            <option value="LOJA_FISICA">Loja física</option>
            <option value="LOJA_ONLINE">Loja online / Instagram</option>
            <option value="REVENDEDORA">Revendedora (porta a porta, catálogo)</option>
            <option value="MARKETPLACE">Marketplaces (Shopee, Mercado Livre)</option>
            <option value="OUTRO">Outro</option>
          </SelectField>
          <div className="flex flex-col gap-2">
            <TextField label="Inscrição estadual" disabled={data.ie_exempt} value={data.ie_exempt ? "" : data.state_registration} onChange={(e) => set("state_registration", e.target.value)} error={err("state_registration")} />
            <CheckField label="Isento de inscrição estadual (MEI e outros)" checked={data.ie_exempt} onChange={(e) => { set("ie_exempt", e.target.checked); setErrors((x) => ({ ...x, state_registration: undefined })); }} />
          </div>
          <TextField label="Instagram da loja" optional placeholder="@sualoja" value={data.instagram} onChange={(e) => set("instagram", e.target.value)} />
        </Fields>
      )}

      {/* ---------------- endereço (as duas contas) ---------------- */}
      {step === 1 && (
        <Fields>
          <TextField label="CEP" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" value={data.cep}
            onChange={(e) => { const v = maskCep(e.target.value); set("cep", v); if (onlyDigits(v).length === 8) fillCep(v); }}
            error={err("cep")} hint={cepBusy ? "Buscando endereço..." : <a href="https://buscacepinter.correios.com.br/" target="_blank" rel="noreferrer" className="underline">Não sei meu CEP</a>} />
          <div className="hidden sm:block" />
          <TextField label="Rua / avenida" autoComplete="address-line1" value={data.street} onChange={(e) => set("street", e.target.value)} error={err("street")} className="sm:col-span-2" />
          <TextField label="Número" inputMode="numeric" value={data.number} onChange={(e) => set("number", e.target.value)} error={err("number")} />
          <TextField label="Complemento" optional autoComplete="address-line2" placeholder="Apto, bloco, sala" value={data.complement} onChange={(e) => set("complement", e.target.value)} />
          <TextField label="Bairro" value={data.district} onChange={(e) => set("district", e.target.value)} error={err("district")} />
          <TextField label="Cidade" autoComplete="address-level2" value={data.city} onChange={(e) => set("city", e.target.value)} error={err("city")} />
          <SelectField label="Estado" autoComplete="address-level1" value={data.state} onChange={(e) => set("state", e.target.value)} error={err("state")}>
            <option value="">UF</option>
            {UFS.map((uf) => <option key={uf} value={uf}>{uf}</option>)}
          </SelectField>
          <TextField label="Ponto de referência" optional value={data.reference} onChange={(e) => set("reference", e.target.value)} />
        </Fields>
      )}

      {/* ---------------- acesso ---------------- */}
      {step === 2 && (
        <Fields>
          {type === "ATACADO" && (
            <>
              <TextField label="Nome do responsável" autoComplete="name" value={data.responsible_name} onChange={(e) => set("responsible_name", e.target.value)} error={err("responsible_name")} className="sm:col-span-2" />
              <TextField label="CPF do responsável" optional inputMode="numeric" placeholder="000.000.000-00" value={data.responsible_cpf} onChange={(e) => set("responsible_cpf", maskCpf(e.target.value))} error={err("responsible_cpf")} />
              <TextField label="WhatsApp da loja" type="tel" inputMode="tel" placeholder="(11) 90000-0000" value={data.phone} onChange={(e) => set("phone", maskPhone(e.target.value))} error={err("phone")} />
            </>
          )}
          <TextField label="E-mail" type="email" inputMode="email" autoComplete="email" value={data.email} onChange={(e) => set("email", e.target.value)} error={err("email")} className="sm:col-span-2" hint="Você vai receber um código de 6 números para confirmar." />
          <PasswordField label="Crie uma senha" autoComplete="new-password" showStrength value={data.password} onChange={(e) => set("password", e.target.value)} error={err("password")} />
          <PasswordField label="Repita a senha" autoComplete="new-password" value={data.password_confirm} onChange={(e) => set("password_confirm", e.target.value)} error={err("password_confirm")} />
          {type === "VAREJO" && (
            <TextField label="Previsão de nascimento do bebê" optional type="date" value={data.baby_due_date} onChange={(e) => set("baby_due_date", e.target.value)} className="sm:col-span-2"
              hint="Ou a data em que ele nasceu. Ajuda a sugerir tamanhos e lembrar datas especiais." />
          )}
          <div className="flex flex-col gap-3 rounded-2xl bg-white p-5 sm:col-span-2">
            <CheckField label="Quero receber avisos do pedido pelo WhatsApp" checked={data.accepts_whatsapp} onChange={(e) => set("accepts_whatsapp", e.target.checked)} />
            <CheckField label="Quero receber novidades e promoções por e-mail" checked={data.accepts_marketing} onChange={(e) => set("accepts_marketing", e.target.checked)} />
            <CheckField
              label={<>Li e aceito os <Link href="/termos/" target="_blank" className="font-bold underline">termos de uso</Link> e a <Link href="/privacidade/" target="_blank" className="font-bold underline">política de privacidade</Link>.</>}
              checked={data.terms} onChange={(e) => set("terms", e.target.checked)} error={err("terms")}
            />
          </div>
        </Fields>
      )}

      <div className="flex flex-col-reverse items-stretch gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="secondary" onClick={() => (step === 0 ? setType(null) : setStep(step - 1))}>
          <ArrowLeft className="size-4" aria-hidden /> Voltar
        </Button>
        <Button type="submit" loading={busy} className="sm:min-w-48">
          {step < 2 ? "Continuar" : "Criar minha conta"}
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
function Fields({ children }: { children: ReactNode }) {
  return <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">{children}</div>;
}

function Stepper({ titles, current }: { titles: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Etapas do cadastro">
      {titles.map((t, i) => (
        <li key={t} className="flex flex-1 items-center gap-2" aria-current={i === current ? "step" : undefined}>
          <span className={cn(
            "grid size-8 shrink-0 place-items-center rounded-full text-sm font-extrabold",
            i < current && "bg-elefante text-tinta",
            i === current && "bg-tinta text-white",
            i > current && "border-2 border-tinta/15 text-tinta-soft",
          )}>
            {i < current ? <Check className="size-4" aria-label="concluída" /> : i + 1}
          </span>
          <span className={cn("whitespace-nowrap text-sm", i === current ? "font-bold" : "hidden text-tinta-soft sm:inline")}>{t}</span>
          {i < titles.length - 1 && <span className="h-0.5 flex-1 rounded-full bg-tinta/10" aria-hidden />}
        </li>
      ))}
    </ol>
  );
}

function TypeTile({ icon, title, text, tone, onClick }: { icon: ReactNode; title: string; text: string; tone: "azul" | "rosa"; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={cn(
        "group flex items-start gap-4 rounded-3xl p-6 text-left text-tinta transition-transform hover:-translate-y-0.5",
        tone === "azul" ? "bg-elefante-100" : "bg-algodao-100",
      )}>
      <span className={cn("grid size-12 shrink-0 place-items-center rounded-full", tone === "azul" ? "bg-elefante" : "bg-algodao")}>{icon}</span>
      <span className="flex flex-col gap-1">
        <span className="font-display text-xl">{title}</span>
        <span className="text-tinta-soft">{text}</span>
      </span>
    </button>
  );
}

function SuccessPanel({ type, email, needsConfirm }: { type: AccountType; email: string; needsConfirm: boolean }) {
  return (
    <div className="flex flex-col items-start gap-5">
      <span className="grid size-14 place-items-center rounded-full bg-elefante"><MailCheck className="size-7" aria-hidden /></span>
      <h2 className="text-3xl">{needsConfirm ? "Confirme seu e-mail" : "Conta criada e confirmada"}</h2>
      {needsConfirm && (
        <p className="text-lg">Enviamos um código para <strong>{email}</strong>.</p>
      )}
      {type === "ATACADO" && (
        <Alert tone="info">
          Nossa equipe confere o CNPJ e libera os preços de atacado, normalmente em até 1 dia útil. Você recebe o aviso pelo WhatsApp. Enquanto isso, já pode ver o catálogo.
        </Alert>
      )}
      <Link href={needsConfirm ? "/entrar/" : "/minha-conta/"} className="inline-flex min-h-12 items-center rounded-full bg-tinta px-6 font-bold text-white">
        {needsConfirm ? "Ir para o login" : "Ver minha conta"}
      </Link>
    </div>
  );
}
