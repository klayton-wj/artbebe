import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-5 text-center">
      <div>
        <h1 className="text-4xl">Página não encontrada</h1>
        <p className="mt-3 text-tinta-soft">O endereço pode ter mudado.</p>
        <Link href="/" className="mt-6 inline-flex min-h-12 items-center rounded-full bg-tinta px-6 font-bold text-white">Ir para a loja</Link>
      </div>
    </main>
  );
}
