import type { Metadata } from "next";
import { StoreHeader } from "@/components/store/store-header";
import { StoreFooter } from "@/components/store/store-footer";
import { whatsappLink } from "@/lib/utils";

export const metadata: Metadata = { title: "Trocas e devoluções", description: "Como trocar ou devolver um produto da Art Bebê: prazos, peças bordadas e passo a passo.", alternates: { canonical: "./" } };

const BLOCKS: { t: string; p: string[] }[] = [
  { t: "Arrependimento: 7 dias", p: ["Comprou pelo site e mudou de ideia? Você tem 7 dias corridos a partir do recebimento para desistir, como garante o Código de Defesa do Consumidor (art. 49).",
    "A peça precisa voltar sem uso, com etiqueta e na embalagem. Devolvemos o valor pago, incluindo o frete de ida, pelo mesmo meio de pagamento."] },
  { t: "Peças com nome bordado", p: ["Peças personalizadas são feitas só para você. Por isso conferimos a grafia antes de bordar e pedimos sua confirmação no carrinho.",
    "Se o bordado sair diferente do que você confirmou, refazemos sem custo. Para desistência de peça personalizada sem defeito, fale com a gente antes: avaliamos caso a caso."] },
  { t: "Defeito de fabricação: 90 dias", p: ["Costura soltando, tecido com falha ou zíper com problema? Você tem 90 dias a partir do recebimento para reclamar. Consertamos, trocamos a peça ou devolvemos o valor."] },
  { t: "Troca de tamanho ou cor", p: ["Trocamos uma vez, em até 30 dias, peças sem uso e sem personalização, se houver estoque. O frete de volta fica por sua conta; o de envio da nova peça, por nossa."] },
  { t: "Revenda (atacado)", p: ["Pedidos de atacado têm a garantia de defeito de fabricação. Trocas por giro de estoque seguem o combinado comercial com cada revendedora."] },
  { t: "Como pedir", p: ["Mande no WhatsApp o número do pedido, fotos da peça e o motivo. Respondemos em até 1 dia útil com a etiqueta de envio ou o endereço da fábrica para entrega em mãos (Vila Prudente, São Paulo)."] },
];

export default function TrocasPage() {
  return (
    <>
      <StoreHeader />
      <main className="mx-auto max-w-3xl px-5 py-10">
        <h1 className="text-4xl sm:text-5xl">Trocas e devoluções</h1>
        <p className="mt-3 text-lg text-tinta-soft">Enxoval é para durar. Se algo não ficou como você esperava, resolvemos juntas.</p>
        <div className="mt-8 flex flex-col gap-4">
          {BLOCKS.map((b) => (
            <section key={b.t} className="rounded-3xl bg-white p-5 sm:p-6">
              <h2 className="text-2xl">{b.t}</h2>
              {b.p.map((x) => <p key={x} className="mt-2">{x}</p>)}
            </section>
          ))}
        </div>
        <a href={whatsappLink("Oi! Quero trocar ou devolver um produto. Número do pedido: ")} target="_blank" rel="noreferrer"
          className="mt-8 inline-flex min-h-12 items-center rounded-full bg-[#1f9d55] px-6 font-extrabold text-white">Pedir troca pelo WhatsApp</a>
      </main>
      <StoreFooter />
    </>
  );
}
