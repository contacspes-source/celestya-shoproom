/**
 * Fotos de productos, guardadas en R2 (bucket celestya-fotos).
 *
 *   GET  /fotos/<archivo>                → la foto (pública, con caché larga)
 *   POST /panel/api/productos/<id>/foto  → sube o reemplaza la foto (solo panel)
 *   DELETE /panel/api/productos/<id>/foto → quita la foto (solo panel)
 *
 * Cada foto subida recibe un nombre nuevo ("tenis-air-max-k3j9x2.webp"),
 * así que nunca cambia el contenido de un nombre: el navegador y
 * Cloudflare pueden guardarla en caché un año sin riesgo.
 */
import type { BaseD1 } from "./manejador";

/** Lo mínimo de R2 que usamos (así las pruebas pueden usar uno falso). */
export interface ObjetoR2 {
  body: ReadableStream | null;
  httpEtag: string;
  httpMetadata?: { contentType?: string };
}
export interface BucketR2 {
  get(clave: string): Promise<ObjetoR2 | null>;
  put(clave: string, valor: ArrayBuffer, opciones?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  delete(clave: string): Promise<void>;
}

export const MAX_BYTES_FOTO = 5 * 1024 * 1024;

/** Mismas reglas que la columna producto.foto de la base. */
export const esNombreFoto = (n: string) =>
  n.length >= 6 && n.length <= 180 && /^[a-z0-9_-][a-z0-9._-]*\.(webp|jpg|jpeg|png)$/.test(n);

const EXTENSION: Record<string, string> = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" };

/** Revisa los primeros bytes: que de verdad sea la imagen que dice ser. */
export function tipoReal(bytes: Uint8Array): string | null {
  const b = (i: number) => bytes[i] ?? -1;
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47) return "image/png";
  const texto = (desde: number, hasta: number) => String.fromCharCode(...bytes.slice(desde, hasta));
  if (texto(0, 4) === "RIFF" && texto(8, 12) === "WEBP") return "image/webp";
  return null;
}

const json = (cuerpo: unknown, estado: number) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" },
  });

/** GET/HEAD /fotos/<archivo> */
export async function servirFoto(peticion: Request, bucket: BucketR2 | undefined, archivo: string): Promise<Response> {
  if (peticion.method !== "GET" && peticion.method !== "HEAD") return new Response("Método no permitido", { status: 405, headers: { Allow: "GET, HEAD" } });
  if (!bucket || !esNombreFoto(archivo)) return new Response("No existe", { status: 404 });
  const objeto = await bucket.get(archivo);
  if (!objeto) return new Response("No existe", { status: 404 });
  const extension = archivo.split(".").pop() as string;
  const tipo = objeto.httpMetadata?.contentType ?? (extension === "jpg" ? "image/jpeg" : `image/${extension}`);
  return new Response(peticion.method === "HEAD" ? null : objeto.body, {
    headers: {
      "Content-Type": tipo,
      ETag: objeto.httpEtag,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

const aleatorio = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map((n) => (n % 36).toString(36)).join("");
};

/** POST /panel/api/productos/<id>/foto (el cuerpo son los bytes de la imagen). Ya pasó el candado y la revisión de origen. */
export async function subirFoto(peticion: Request, db: BaseD1, bucket: BucketR2 | undefined, id: number): Promise<Response> {
  if (!bucket) return json({ error: "Las fotos aún no están configuradas (falta el bucket R2)" }, 503);
  const declarado = (peticion.headers.get("Content-Type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (!EXTENSION[declarado]) return json({ error: "La foto debe ser WebP, JPG o PNG", errores: ["La foto debe ser WebP, JPG o PNG"] }, 415);
  const largo = Number(peticion.headers.get("Content-Length") ?? "0");
  if (largo > MAX_BYTES_FOTO) return json({ error: "La foto pesa más de 5 MB", errores: ["La foto pesa más de 5 MB"] }, 413);

  const bytes = new Uint8Array(await peticion.arrayBuffer());
  if (bytes.byteLength === 0) return json({ error: "No llegó ninguna foto", errores: ["No llegó ninguna foto"] }, 400);
  if (bytes.byteLength > MAX_BYTES_FOTO) return json({ error: "La foto pesa más de 5 MB", errores: ["La foto pesa más de 5 MB"] }, 413);
  if (tipoReal(bytes) !== declarado) return json({ error: "El archivo no es una imagen válida", errores: ["El archivo no es una imagen válida"] }, 415);

  const { results } = await db.prepare("select clave, foto from producto where id = ?").bind(id).all<{ clave: string; foto: string | null }>();
  const producto = results[0];
  if (!producto) return json({ error: "Ese producto no existe" }, 404);

  const nombre = `${producto.clave.slice(0, 120).replace(/-+$/, "")}-${aleatorio()}.${EXTENSION[declarado]}`;
  await bucket.put(nombre, bytes.buffer, { httpMetadata: { contentType: declarado } });
  try {
    await db.batch([db.prepare("update producto set foto = ? where id = ?").bind(nombre, id)]);
  } catch {
    // si la base no la acepta, no dejamos la foto huérfana en R2
    await bucket.delete(nombre).catch(() => {});
    console.error("fotos: la base rechazó la foto nueva");
    return json({ error: "No se pudo guardar la foto. Intenta de nuevo." }, 500);
  }
  // la foto anterior ya no la usa nadie
  if (producto.foto) await bucket.delete(producto.foto).catch(() => console.error("fotos: no se pudo borrar la anterior"));
  return json({ foto: nombre }, 201);
}

/** DELETE /panel/api/productos/<id>/foto */
export async function quitarFoto(db: BaseD1, bucket: BucketR2 | undefined, id: number): Promise<Response> {
  const { results } = await db.prepare("select foto from producto where id = ?").bind(id).all<{ foto: string | null }>();
  if (!results[0]) return json({ error: "Ese producto no existe" }, 404);
  const anterior = results[0].foto;
  await db.batch([db.prepare("update producto set foto = null where id = ?").bind(id)]);
  if (anterior && bucket) await bucket.delete(anterior).catch(() => console.error("fotos: no se pudo borrar la foto"));
  return json({ foto: null }, 200);
}
