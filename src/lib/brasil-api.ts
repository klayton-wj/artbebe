// Consultas públicas usadas no cadastro (chamadas direto do navegador).
import { normalizeCnpj, onlyDigits } from "./validators/documents";

export type CepResult = { street: string; district: string; city: string; state: string };

export async function lookupCep(cep: string): Promise<CepResult | null> {
  const d = onlyDigits(cep);
  if (d.length !== 8) return null;
  try {
    const res = await fetch(`https://viacep.com.br/ws/${d}/json/`);
    if (!res.ok) return null;
    const j = await res.json();
    if (j.erro) return null;
    return { street: j.logradouro ?? "", district: j.bairro ?? "", city: j.localidade ?? "", state: j.uf ?? "" };
  } catch {
    return null;
  }
}

export type CnpjResult = {
  legalName: string;
  tradeName: string;
  status: string; // ATIVA, BAIXADA, INAPTA...
  cep: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  phone: string;
};

export async function lookupCnpj(cnpj: string): Promise<CnpjResult | null> {
  const c = normalizeCnpj(cnpj);
  if (c.length !== 14) return null;
  try {
    const res = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${c}`);
    if (!res.ok) return null;
    const j = await res.json();
    return {
      legalName: j.razao_social ?? "",
      tradeName: j.nome_fantasia ?? "",
      status: j.descricao_situacao_cadastral ?? "",
      cep: onlyDigits(String(j.cep ?? "")),
      street: [j.descricao_tipo_de_logradouro, j.logradouro].filter(Boolean).join(" "),
      number: j.numero ?? "",
      complement: j.complemento ?? "",
      district: j.bairro ?? "",
      city: j.municipio ?? "",
      state: j.uf ?? "",
      phone: onlyDigits(String(j.ddd_telefone_1 ?? "")),
    };
  } catch {
    return null;
  }
}
