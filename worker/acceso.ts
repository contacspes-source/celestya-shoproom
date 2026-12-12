/**
 * Candado del panel: revisa que la petición venga de Cloudflare Access.
 *
 * Cloudflare Access se pone delante de /panel y pide iniciar sesión.
 * Cuando alguien entra, Access agrega a cada petición la cabecera
 * `Cf-Access-Jwt-Assertion`: un "pase" (JWT) firmado por Cloudflare
 * que dice quién es la persona y para qué aplicación es.
 *
 * Aquí revisamos ese pase por nuestra cuenta (doble candado): si Access
 * estuviera mal configurado, o alguien llegara por otra dirección, el
 * Worker igual cierra la puerta.
 *
 * Qué revisamos:
 *  1. La firma es RS256 y la hizo una llave publicada por tu equipo de
 *     Access en <equipo>/cdn-cgi/access/certs.
 *  2. `iss` (quién lo emitió) es tu equipo.
 *  3. `aud` (para quién es) incluye el AUD de la aplicación del panel.
 *  4. No ha vencido (`exp`) ni es "del futuro" (`nbf`).
 *
 * Docs: https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
 */

/** Configuración de Access. Ninguno de los dos valores es secreto. */
export interface ConfigAcceso {
  /** p. ej. https://celestya.cloudflareaccess.com */
  equipo: string;
  /** "Application Audience (AUD) Tag" de la aplicación del panel */
  aud: string;
}

/** Una llave pública tal como la publica Access (formato JWK). */
export interface LlavePublica extends JsonWebKey {
  kid?: string;
}

/** Quién pidió (lo que nos importa del pase). */
export interface Usuario {
  correo: string;
}

export type ObtenerLlaves = (equipo: string) => Promise<LlavePublica[]>;

/** Margen para relojes un poco desfasados. */
const TOLERANCIA_SEGUNDOS = 60;

const base64url = (texto: string): Uint8Array<ArrayBuffer> => {
  const b64 = texto.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(texto.length / 4) * 4, "=");
  const binario = atob(b64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
};

const leerJson = (parte: string): Record<string, unknown> | null => {
  try {
    const valor: unknown = JSON.parse(new TextDecoder().decode(base64url(parte)));
    return valor && typeof valor === "object" && !Array.isArray(valor) ? (valor as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

const sinDiagonalFinal = (url: string) => url.replace(/\/+$/, "");

/** Lee el pase de la petición (solo de la cabecera; ver docs: la cookie no siempre llega). */
export const paseDe = (peticion: Request): string | null => peticion.headers.get("Cf-Access-Jwt-Assertion");

/**
 * Revisa un pase. Devuelve el usuario si todo cuadra, o null si no.
 * Nunca lanza error: ante cualquier duda, la puerta queda cerrada.
 */
export async function verificarPase(
  pase: string | null,
  config: ConfigAcceso,
  obtenerLlaves: ObtenerLlaves,
  ahora: number = Date.now(),
): Promise<Usuario | null> {
  if (!pase) return null;
  const partes = pase.split(".");
  if (partes.length !== 3) return null;
  const [parteCabecera, parteDatos, parteFirma] = partes as [string, string, string];

  const cabecera = leerJson(parteCabecera);
  const datos = leerJson(parteDatos);
  if (!cabecera || !datos) return null;
  // solo aceptamos RS256: así nadie puede mandar un pase "sin firma" (alg: none)
  if (cabecera.alg !== "RS256" || typeof cabecera.kid !== "string") return null;

  // quién lo emitió y para quién es
  const equipo = sinDiagonalFinal(config.equipo);
  if (typeof datos.iss !== "string" || sinDiagonalFinal(datos.iss) !== equipo) return null;
  const audiencias = Array.isArray(datos.aud) ? datos.aud : [datos.aud];
  if (!audiencias.includes(config.aud)) return null;

  // vigencia
  const segundos = Math.floor(ahora / 1000);
  if (typeof datos.exp !== "number" || datos.exp + TOLERANCIA_SEGUNDOS < segundos) return null;
  if (typeof datos.nbf === "number" && datos.nbf - TOLERANCIA_SEGUNDOS > segundos) return null;

  if (typeof datos.email !== "string" || datos.email === "") return null;

  // la firma, con la llave que el pase dice haber usado
  let llaves: LlavePublica[];
  try {
    llaves = await obtenerLlaves(equipo);
  } catch {
    return null;
  }
  const jwk = llaves.find((l) => l.kid === cabecera.kid && l.kty === "RSA");
  if (!jwk) return null;
  try {
    const llave = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, n: jwk.n, e: jwk.e },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const firmado = new TextEncoder().encode(`${parteCabecera}.${parteDatos}`);
    const valida = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", llave, base64url(parteFirma), firmado);
    return valida ? { correo: datos.email } : null;
  } catch {
    return null;
  }
}

// Las llaves de Access cambian pocas veces; las guardamos unos minutos
// en la memoria del Worker para no pedirlas en cada petición.
const MINUTOS_EN_MEMORIA = 10;
let enMemoria: { equipo: string; llaves: LlavePublica[]; hasta: number } | null = null;

/** Pide las llaves públicas a Access (las de verdad, en producción). */
export const llavesDeAccess: ObtenerLlaves = async (equipo) => {
  const ahora = Date.now();
  if (enMemoria && enMemoria.equipo === equipo && enMemoria.hasta > ahora) return enMemoria.llaves;
  const respuesta = await fetch(`${equipo}/cdn-cgi/access/certs`);
  if (!respuesta.ok) throw new Error(`certs: ${respuesta.status}`);
  const cuerpo = (await respuesta.json()) as { keys?: LlavePublica[] };
  const llaves = Array.isArray(cuerpo.keys) ? cuerpo.keys : [];
  enMemoria = { equipo, llaves, hasta: ahora + MINUTOS_EN_MEMORIA * 60_000 };
  return llaves;
};
