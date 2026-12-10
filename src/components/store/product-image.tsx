import { cn, } from "@/lib/utils";
import { imageUrl } from "@/lib/catalog";

const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
const TINTS = ["bg-elefante-100", "bg-algodao-100", "bg-linho", "bg-nuvem"];

/** Foto do produto; sem foto, um espaço reservado com a marca. */
export function ProductImage({ src, alt, seed = 0, className }: { src?: string | null; alt: string; seed?: number; className?: string }) {
  const url = imageUrl(src);
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={alt} loading="lazy" className={cn("size-full object-cover", className)} />;
  }
  return (
    <div className={cn("grid size-full place-items-center", TINTS[seed % TINTS.length], className)} role="img" aria-label={`${alt} (foto em breve)`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${base}/logo-artbebe.png`} alt="" className="w-1/3 max-w-28 rounded-full opacity-70" />
    </div>
  );
}
