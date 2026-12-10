import { imageUrl } from "@/lib/catalog";
import { cn } from "@/lib/utils";

/** Produto "objeto": recorte com sombra; sem recorte, foto em moldura arredondada. */
export function FloatingProduct({ cutout, photo, alt, className }: { cutout?: string | null; photo?: string | null; alt: string; className?: string }) {
  const c = imageUrl(cutout);
  const p = imageUrl(photo);
  if (c) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={c} alt={alt} draggable={false} className={cn("pointer-events-none select-none object-contain drop-shadow-[0_40px_40px_rgba(27,39,64,.28)]", className)} />;
  }
  if (!p) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={p} alt={alt} draggable={false} className={cn("pointer-events-none select-none rounded-[2rem] object-cover shadow-[0_40px_80px_-30px_rgba(27,39,64,.45)] ring-8 ring-white", className)} />;
}
