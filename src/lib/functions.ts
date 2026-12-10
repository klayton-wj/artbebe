// Chamada das Edge Functions do Supabase com mensagem de erro legível.
import { getSupabase, isSupabaseConfigured } from "./supabase/client";

export async function callFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  if (!isSupabaseConfigured) throw new Error("Supabase não configurado.");
  const { data, error } = await getSupabase().functions.invoke(name, { body });
  if (error) {
    let msg = error.message;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try { const j = await ctx.json(); if (j?.error) msg = j.error; } catch { /* corpo não-JSON */ }
    }
    if (/Failed to send a request|not found|404/i.test(msg)) msg = `A função "${name}" ainda não foi publicada no Supabase (veja o README).`;
    throw new Error(msg);
  }
  return data as T;
}

/** Reduz a foto no navegador (máx. 1600 px, WebP) antes de enviar. */
export async function compressImage(file: File, max = 1600): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem.");
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Falha ao converter a imagem"))), "image/webp", 0.86));
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Envia a foto para o bucket público "produtos" e devolve o caminho salvo. */
export async function uploadImage(folder: string, file: File): Promise<string> {
  const blob = await compressImage(file);
  const safe = file.name.toLowerCase().replace(/\.[a-z0-9]+$/, "").normalize("NFD").replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  const path = `${folder}/${Date.now()}-${safe || "foto"}.webp`;
  const { error } = await getSupabase().storage.from("produtos").upload(path, blob, { contentType: "image/webp", upsert: false });
  if (error) throw new Error(`Não foi possível enviar a foto: ${error.message}`);
  return path;
}

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
