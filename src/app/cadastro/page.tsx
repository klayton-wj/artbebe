import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";

export const metadata: Metadata = { title: "Criar cadastro" };

export default function CadastroPage() {
  return (
    <AuthShell aside={
      <>
        <h2 className="text-4xl">Enxoval feito aqui, com o nome do seu bebê.</h2>
        <ul className="mt-6 flex flex-col gap-3 text-lg text-tinta/85">
          <li>Bordado conferido letra por letra antes de ir para a máquina.</li>
          <li>Acompanhe a produção do pedido pela sua conta.</li>
          <li>Lojistas compram com preço de fábrica a partir de R$ 500.</li>
        </ul>
      </>
    }>
      <h1 className="text-3xl sm:text-4xl">Criar cadastro</h1>
      <p className="mb-8 mt-2 text-tinta-soft">Escolha como você vai comprar com a Art Bebê.</p>
      <SignupForm />
    </AuthShell>
  );
}
