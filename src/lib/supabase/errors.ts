// Traduz mensagens do Supabase Auth/PostgREST para o cliente.
const MAP: [RegExp, string][] = [
  [/invalid login credentials/i, "E-mail ou senha incorretos."],
  [/email not confirmed/i, "Confirme seu e-mail antes de entrar. Procure o link na sua caixa de entrada (e no spam)."],
  [/user already registered/i, "Este e-mail já tem cadastro. Use \"Entrar\" ou \"Esqueci minha senha\"."],
  [/password should be at least/i, "A senha precisa ter pelo menos 8 caracteres."],
  [/rate limit|too many requests|security purposes/i, "Muitas tentativas seguidas. Aguarde um minuto e tente de novo."],
  [/database error saving new user/i, "Não foi possível concluir o cadastro. Confira CPF/CNPJ e tente de novo."],
  [/failed to fetch|network/i, "Sem conexão com o servidor. Verifique sua internet."],
];

export function friendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : typeof err === "object" && err && "message" in err ? String((err as { message: unknown }).message) : String(err);
  for (const [re, text] of MAP) if (re.test(msg)) return text;
  return msg || "Algo deu errado. Tente de novo.";
}
