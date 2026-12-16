/**
 * Prepara una foto en el navegador antes de subirla: la achica a 1200 px
 * por lado y la convierte a WebP. Una foto de celular de 4 MB queda en
 * unos 150–300 KB, así la tienda carga rápido y R2 casi no se llena.
 */
import { LADO_MAXIMO_FOTO, medidasReducidas } from "../negocio/panel";

const comoBlob = (canvas: HTMLCanvasElement, tipo: string, calidad: number) =>
  new Promise<Blob | null>((listo) => canvas.toBlob(listo, tipo, calidad));

export async function prepararFoto(archivo: File): Promise<Blob> {
  // "from-image" respeta la orientación que guarda el celular (fotos que salían de lado)
  const imagen = await createImageBitmap(archivo, { imageOrientation: "from-image" });
  const { ancho, alto } = medidasReducidas(imagen.width, imagen.height, LADO_MAXIMO_FOTO);
  const canvas = document.createElement("canvas");
  canvas.width = ancho;
  canvas.height = alto;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Sin canvas");
  ctx.drawImage(imagen, 0, 0, ancho, alto);
  imagen.close();
  // algunos navegadores viejos no saben hacer WebP: entonces JPG
  const webp = await comoBlob(canvas, "image/webp", 0.85);
  if (webp && webp.type === "image/webp") return webp;
  const jpg = await comoBlob(canvas, "image/jpeg", 0.85);
  if (!jpg) throw new Error("No se pudo preparar la foto");
  return jpg;
}
