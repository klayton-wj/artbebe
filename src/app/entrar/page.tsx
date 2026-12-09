import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Entrar" };

export default function EntrarPage() {
  return (
    <AuthShell aside={
      <>
        <h2 className="text-4xl">Que bom te ver de novo.</h2>
        <p className="mt-4 text-lg text-tinta/80">Acompanhe seus pedidos, a produção dos bordados e, se você revende, faça a reposição com preço de atacado.</p>
      </>
    }>
      <h1 className="text-3xl sm:text-4xl">Entrar na sua conta</h1>
      <p className="mb-8 mt-2 text-tinta-soft">Use o e-mail e a senha do seu cadastro.</p>
      <Suspense><LoginForm /></Suspense>
    </AuthShell>
  );
}
