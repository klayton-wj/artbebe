import { isSupabaseConfigured } from "@/lib/supabase/client";

export function ConfigWarning() {
  if (isSupabaseConfigured) return null;
  return (
    <div className="bg-algodao px-5 py-2 text-center text-sm font-semibold">
      Modo demonstração: defina NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY para ligar login e cadastro.
    </div>
  );
}
