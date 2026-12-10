"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ProductImage } from "./product-image";
import { fetchCategories, DEMO_CATEGORIES, type Category } from "@/lib/catalog";

export function CategoryCircles() {
  const [cats, setCats] = useState<Category[]>(DEMO_CATEGORIES);
  useEffect(() => { fetchCategories().then(setCats); }, []);
  return (
    <ul className="no-scrollbar -mx-5 flex gap-6 overflow-x-auto px-5 pb-2 lg:justify-center lg:gap-10">
      {cats.map((c, i) => (
        <li key={c.id} className="shrink-0">
          <Link href={`/produtos/?categoria=${c.slug}`} className="group flex w-28 flex-col items-center gap-3 text-center sm:w-36">
            <span className="size-28 overflow-hidden rounded-full ring-4 ring-transparent transition group-hover:ring-algodao sm:size-36">
              <ProductImage src={c.image_url} alt={c.name} seed={i} />
            </span>
            <span className="font-bold leading-tight group-hover:text-rosa">{c.name}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
