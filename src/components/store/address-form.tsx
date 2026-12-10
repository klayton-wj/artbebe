"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert, TextField } from "@/components/ui/field";
import { useAuth } from "@/components/auth/auth-provider";
import { getSupabase } from "@/lib/supabase/client";
import { friendlyError } from "@/lib/supabase/errors";
import { lookupCep } from "@/lib/brasil-api";
import { maskCep, onlyDigits } from "@/lib/validators/documents";

export type Address = { id: string; recipient_name: string; street: string; number: string; complement: string | null; district: string; city: string; state: string; cep: string; is_default: boolean };
export const ADDRESS_SELECT = "id, recipient_name, street, number, complement, district, city, state, cep, is_default";

/** Novo endereço: o CEP preenche rua, bairro e cidade sozinho. */
export function AddressForm({ onSaved, onCancel, makeDefault }: { onSaved: (a: Address) => void; onCancel?: () => void; makeDefault?: boolean }) {
  const { profile } = useAuth();
  const [f, setF] = useState({ recipient_name: profile?.full_name ?? "", cep: "", street: "", number: "", complement: "", district: "", city: "", state: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function onCep(v: string) {
    const cep = maskCep(v);
    setF((x) => ({ ...x, cep }));
    if (onlyDigits(cep).length === 8) {
      const r = await lookupCep(cep);
      if (r) setF((x) => ({ ...x, street: r.street || x.street, district: r.district || x.district, city: r.city, state: r.state }));
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (onlyDigits(f.cep).length !== 8) return setError("Digite o CEP com 8 números.");
    if (!f.street || !f.number || !f.district || !f.city || f.state.length !== 2) return setError("Preencha rua, número, bairro, cidade e UF.");
    setBusy(true); setError(null);
    const { data, error } = await getSupabase().from("addresses").insert({
      profile_id: profile?.id, label: "Entrega", recipient_name: f.recipient_name || profile?.full_name, cep: onlyDigits(f.cep), street: f.street, number: f.number,
      complement: f.complement || null, district: f.district, city: f.city, state: f.state.toUpperCase(), is_default: !!makeDefault,
    }).select(ADDRESS_SELECT).single();
    setBusy(false);
    if (error) return setError(friendlyError(error));
    onSaved(data as Address);
  }

  return (
    <form onSubmit={save} className="grid gap-3 rounded-2xl bg-white p-4 sm:grid-cols-6">
      {error && <div className="sm:col-span-6"><Alert tone="error">{error}</Alert></div>}
      <TextField label="CEP" value={f.cep} onChange={(e) => onCep(e.target.value)} inputMode="numeric" autoComplete="postal-code" className="sm:col-span-2" />
      <TextField label="Quem recebe" value={f.recipient_name} onChange={set("recipient_name")} autoComplete="name" className="sm:col-span-4" />
      <TextField label="Rua" value={f.street} onChange={set("street")} autoComplete="address-line1" className="sm:col-span-4" />
      <TextField label="Número" value={f.number} onChange={set("number")} inputMode="numeric" className="sm:col-span-2" />
      <TextField label="Complemento" optional value={f.complement} onChange={set("complement")} autoComplete="address-line2" className="sm:col-span-3" />
      <TextField label="Bairro" value={f.district} onChange={set("district")} className="sm:col-span-3" />
      <TextField label="Cidade" value={f.city} onChange={set("city")} autoComplete="address-level2" className="sm:col-span-4" />
      <TextField label="UF" value={f.state} onChange={(e) => setF((x) => ({ ...x, state: e.target.value.toUpperCase().slice(0, 2) }))} autoComplete="address-level1" className="sm:col-span-2" />
      <div className="flex flex-wrap gap-2 sm:col-span-6">
        <Button type="submit" loading={busy}>Salvar endereço</Button>
        {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancelar</Button>}
      </div>
    </form>
  );
}
