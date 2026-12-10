import type { Metadata } from "next";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter } from "@/components/store/store-footer";
import { whatsappLink } from "@/lib/utils";

export const metadata: Metadata = { title: "Privacidade", description: "Como a Art Bebê usa e protege seus dados (LGPD).", alternates: { canonical: "./" } };

const ITEMS: [string, string][] = [
  ["Quem cuida dos dados", "Art Bebê, CNPJ 35.248.741/0001-70, São Paulo/SP. Para falar sobre seus dados, use o WhatsApp da loja."],
  ["O que guardamos", "Nome, e-mail, CPF ou CNPJ, telefone, endereços e pedidos. Usamos para entregar, emitir nota fiscal, avisar o andamento do pedido e dar suporte."],
  ["Pagamento", "Os dados do cartão são digitados no Mercado Pago e não passam pelo nosso site."],
  ["Com quem compartilhamos", "Só com quem precisa para o pedido acontecer: meio de pagamento, transportadora, emissor de nota fiscal e serviços de e-mail e WhatsApp."],
  ["Cookies", "Os necessários mantêm seu login e carrinho. Os de medição (Google Analytics) e anúncios (Meta) só são ligados se você aceitar no aviso."],
  ["Seus direitos", "Você pode pedir uma cópia, a correção ou a exclusão dos seus dados. Pedidos e notas fiscais ficam guardados pelo prazo que a lei fiscal exige."],
];

export default function PrivacidadePage() {
  return (
    <>
      <StoreHeader />
      <main className="mx-auto max-w-3xl px-5 py-10">
        <h1 className="text-4xl sm:text-5xl">Privacidade</h1>
        <dl className="mt-8 flex flex-col gap-4">
          {ITEMS.map(([t, d]) => <div key={t} className="rounded-3xl bg-white p-5"><dt className="font-display text-2xl">{t}</dt><dd className="mt-1">{d}</dd></div>)}
        </dl>
        <a href={whatsappLink("Oi! Quero falar sobre meus dados pessoais.")} target="_blank" rel="noreferrer" className="mt-8 inline-flex min-h-12 items-center rounded-full bg-tinta px-6 font-bold text-white">Falar sobre meus dados</a>
      </main>
      <StoreFooter />
    </>
  );
}
