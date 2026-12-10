"use client";
// Carrinho no navegador (localStorage). Preço exibido é só referência:
// o valor final sempre vem do banco (quote_cart / place_order).
import { useEffect, useState } from "react";

export type CartItem = {
  key: string;               // variant_id + personalização
  variant_id: string;
  sku: string;
  product_slug: string;
  product_name: string;
  variant_name: string;
  image: string | null;
  unit_price_cents: number;
  quantity: number;
  customization?: Record<string, string>;
  customization_confirmed?: boolean;
};

const KEY = "artbebe:cart";
const EVENT = "artbebe:cart";

function read(): CartItem[] {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
}
function write(items: CartItem[]) {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* navegador sem storage */ }
  window.dispatchEvent(new Event(EVENT));
}

export const cart = {
  add(item: Omit<CartItem, "key">) {
    const key = item.variant_id + JSON.stringify(item.customization ?? {});
    const items = read();
    const found = items.find((i) => i.key === key);
    if (found) found.quantity += item.quantity; else items.push({ ...item, key });
    write(items);
  },
  setQty(key: string, qty: number) {
    write(read().map((i) => (i.key === key ? { ...i, quantity: Math.max(1, qty) } : i)));
  },
  remove(key: string) { write(read().filter((i) => i.key !== key)); },
  clear() { write([]); },
};

export function useCart() {
  const [items, setItems] = useState<CartItem[]>([]);
  useEffect(() => {
    const sync = () => setItems(read());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  const count = items.reduce((s, i) => s + i.quantity, 0);
  const total = items.reduce((s, i) => s + i.quantity * i.unit_price_cents, 0);
  return { items, count, total };
}

/** Lista de presentes que o visitante está comprando (fica até fechar o pedido). */
const GIFT_KEY = "artbebe:gift";
export const giftContext = {
  get(): { slug: string; title: string } | null {
    if (typeof window === "undefined") return null;
    try { return JSON.parse(localStorage.getItem(GIFT_KEY) || "null"); } catch { return null; }
  },
  set(v: { slug: string; title: string }) { try { localStorage.setItem(GIFT_KEY, JSON.stringify(v)); } catch { /* sem storage */ } },
  clear() { try { localStorage.removeItem(GIFT_KEY); } catch { /* sem storage */ } },
};
