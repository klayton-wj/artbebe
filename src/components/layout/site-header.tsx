"use client";
import Link from "next/link";
import { UserRound } from "lucide-react";
import { Logo } from "./logo";
import { useAuth } from "@/components/auth/auth-provider";

export function SiteHeader() {
  const { profile, isStaff } = useAuth();
  return (
    <header className="border-b border-tinta/8 bg-white/70 backdrop-blur">
      <div className="mx-auto flex h-18 max-w-6xl items-center justify-between gap-4 px-5">
        <Logo />
        <nav className="flex items-center gap-5 text-[0.95rem] font-semibold">
          <Link href="/revenda/" className="hidden hover:text-elefante-600 sm:inline">Quero revender</Link>
          {isStaff && <Link href="/painel/" className="hover:text-elefante-600">Painel</Link>}
          {profile ? (
            <Link href="/minha-conta/" className="inline-flex items-center gap-2 hover:text-elefante-600">
              <UserRound className="size-5" aria-hidden />
              <span className="max-w-32 truncate">{profile.full_name.split(" ")[0]}</span>
            </Link>
          ) : (
            <Link href="/entrar/" className="inline-flex items-center gap-2 rounded-full border-2 border-tinta/15 px-4 py-2 hover:border-tinta/40">
              <UserRound className="size-5" aria-hidden /> Entrar
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
