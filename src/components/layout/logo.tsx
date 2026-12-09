import Link from "next/link";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";

// Logo provisório recortado do Instagram — troque public/logo-artbebe.png pelo arquivo original em alta.
export function Logo({ size = 44 }: { size?: number }) {
  return (
    <Link href="/" className="inline-flex items-center gap-2.5 text-tinta" aria-label="Art Bebê — página inicial">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${base}/logo-artbebe.png`} alt="" width={size} height={size} className="rounded-full" />
      <span className="font-display text-xl" style={{ fontVariationSettings: '"SOFT" 100' }}>Art Bebê</span>
    </Link>
  );
}
