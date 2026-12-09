import { SiteHeader } from "@/components/layout/site-header";

export const metadata = { title: "Política de privacidade" };

// TODO: substituir pelo texto aprovado pela Art Bebê (LGPD: finalidade, bases legais, retenção, contato do encarregado).
export default function Page() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto max-w-2xl px-5 py-12">
        <h1 className="text-4xl">Política de privacidade</h1>
        <p className="mt-4 text-tinta-soft">Texto em elaboração. Dúvidas: fale com a Art Bebê pelo WhatsApp.</p>
      </main>
    </>
  );
}
