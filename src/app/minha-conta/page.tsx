"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Gift, LogOut, Plus } from "lucide-react";
import { MyOrders } from "@/components/store/my-orders";
import { AddressForm, DeleteAddressButton } from "@/components/store/address-form";
import { RequireAuth } from "@/components/auth/require-auth";
import { useAuth } from "@/components/auth/auth-provider";
import { SiteHeader } from "@/components/layout/site-header";
import { Alert } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { getSupabase } from "@/lib/supabase/client";
import { maskCep, maskCnpj, maskCpf, maskPhone } from "@/lib/validators/documents";

type Address = { id: string; street: string; number: string; complement: string | null; district: string; city: string; state: string; cep: string };
type Company = { cnpj: string; legal_name: string; trade_name: string | null };

function Conta() {
  const { profile, signOut } = useAuth();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [company, setCompany] = useState<Company | null>(null);
  const [adding, setAdding] = useState(false);

  const loadAddresses = () => getSupabase().from("addresses").select("id, street, number, complement, district, city, state, cep").order("is_default", { ascending: false })
    .then(({ data }) => setAddresses((data as Address[]) ?? []));
  useEffect(() => {
    const sb = getSupabase();
    loadAddresses();
    if (profile?.customer_type === "ATACADO")
      sb.from("companies").select("cnpj, legal_name, trade_name").maybeSingle().then(({ data }) => setCompany(data as Company | null));
  }, [profile?.customer_type]);

  if (!profile) return null;
  const wholesale = profile.customer_type === "ATACADO";

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <h1 className="text-3xl sm:text-4xl">Olá, {profile.full_name.split(" ")[0]}</h1>
      <p className="mt-1 text-tinta-soft">{wholesale ? "Conta de revendedor" : "Conta de cliente"}</p>

      {wholesale && profile.status === "EM_ANALISE" && (
        <div className="mt-6"><Alert tone="info">Estamos conferindo seu CNPJ. Assim que aprovarmos, os preços de atacado aparecem no catálogo.</Alert></div>
      )}
      {profile.status === "BLOQUEADO" && (
        <div className="mt-6"><Alert tone="error">Sua conta está bloqueada para compras. Fale com a loja pelo WhatsApp.</Alert></div>
      )}

      <section className="mt-10 grid gap-8 sm:grid-cols-2">
        <div>
          <h2 className="text-xl">Seus dados</h2>
          <dl className="mt-3 flex flex-col gap-2 text-[0.95rem]">
            <div><dt className="text-tinta-soft">E-mail</dt><dd>{profile.email}</dd></div>
            {profile.cpf && <div><dt className="text-tinta-soft">CPF</dt><dd>{maskCpf(profile.cpf)}</dd></div>}
            {profile.phone && <div><dt className="text-tinta-soft">WhatsApp</dt><dd>{maskPhone(profile.phone)}</dd></div>}
            {company && <div><dt className="text-tinta-soft">Empresa</dt><dd>{company.trade_name || company.legal_name}<br />{maskCnpj(company.cnpj)}</dd></div>}
          </dl>
        </div>
        <div>
          <h2 className="text-xl">Endereços</h2>
          <ul className="mt-3 flex flex-col gap-3 text-[0.95rem]">
            {addresses.length === 0 && <li className="text-tinta-soft">Nenhum endereço salvo ainda.</li>}
            {addresses.map((a) => (
              <li key={a.id} className="flex flex-wrap items-start justify-between gap-2 rounded-2xl bg-white p-3">
                <span className="min-w-0 flex-1">{a.street}, {a.number}{a.complement ? ` — ${a.complement}` : ""}<br />{a.district}, {a.city}/{a.state} · {maskCep(a.cep)}</span>
                <DeleteAddressButton id={a.id} onDeleted={() => setAddresses((l) => l.filter((x) => x.id !== a.id))} />
              </li>
            ))}
          </ul>
          <div className="mt-3">{adding
            ? <AddressForm makeDefault={!addresses.length} onCancel={() => setAdding(false)} onSaved={() => { setAdding(false); loadAddresses(); }} />
            : <Button variant="ghost" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden /> Novo endereço</Button>}</div>
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-xl">Pedidos</h2>
        <MyOrders />
      </section>

      <section className="mt-10 rounded-3xl bg-algodao-100 p-5">
        <h2 className="flex items-center gap-2 text-xl"><Gift className="size-5 text-rosa" aria-hidden /> Lista de chá de bebê</h2>
        <p className="mt-1 text-tinta-soft">Monte a lista do enxoval e mande o link para a família presentear.</p>
        <Link href="/listas/" className="mt-3 inline-flex min-h-12 items-center rounded-full bg-rosa px-6 font-extrabold text-white">Minhas listas</Link>
      </section>

      <div className="mt-12 flex flex-wrap gap-3">
        <Link href="/" className="inline-flex min-h-12 items-center rounded-full bg-tinta px-6 font-bold text-white">Ver catálogo</Link>
        <Button variant="secondary" onClick={signOut}><LogOut className="size-4" aria-hidden /> Sair</Button>
      </div>
    </main>
  );
}

export default function MinhaContaPage() {
  return (
    <>
      <SiteHeader />
      <RequireAuth><Conta /></RequireAuth>
    </>
  );
}
