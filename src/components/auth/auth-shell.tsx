import type { ReactNode } from "react";
import { Logo } from "@/components/layout/logo";
import { cn } from "@/lib/utils";

/** Layout das telas de conta: painel da marca (pesponto) + formulário. */
export function AuthShell({ aside, children, tone = "azul" }: { aside: ReactNode; children: ReactNode; tone?: "azul" | "rosa" }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside className={cn("relative hidden p-4 lg:block", tone === "azul" ? "bg-elefante" : "bg-algodao")}>
        <div className="stitch flex h-full flex-col justify-between rounded-[2rem] p-12 text-tinta/40">
          <Logo size={52} />
          <div className="max-w-md text-tinta">{aside}</div>
          <p className="text-sm text-tinta/70">Fabricante e atacadista de enxoval de bebê há 20 anos · São Paulo, SP</p>
        </div>
      </aside>
      <main className="flex flex-col px-5 py-8 sm:px-10 lg:py-14">
        <div className="mb-8 lg:hidden"><Logo /></div>
        <div className="mx-auto w-full max-w-xl flex-1">{children}</div>
      </main>
    </div>
  );
}
