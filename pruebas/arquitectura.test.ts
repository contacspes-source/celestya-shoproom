/**
 * Prueba de arquitectura: hace cumplir la regla de capas leyendo los
 * import de cada archivo. Si alguien (incluido yo dentro de seis meses)
 * hace que una pantalla hable directo con el servidor, esto falla.
 *
 *   presentacion → negocio → datos → (Worker /api) → base D1
 *   compartido   ← cualquiera
 *
 * Aplica al sitio público (sitio/), al panel (panel/) y al Worker
 * (worker/); ninguno puede importar código de otro. Las carpetas que
 * todavía no tienen código simplemente no tienen nada que revisar.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, test } from "vitest";

const RAIZ = join(__dirname, "..");

function archivosTs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((nombre) => {
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) return archivosTs(ruta);
    return /\.ts$/.test(nombre) && !nombre.endsWith(".config.ts") ? [ruta] : [];
  });
}

function importsDe(archivo: string): string[] {
  const codigo = readFileSync(archivo, "utf8");
  return [...codigo.matchAll(/(?:import|export)[^'"]*?from\s+["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)/g)].map(
    (m) => (m[1] ?? m[2]) as string,
  );
}

/** A qué capa pertenece un import (resuelto contra el archivo que lo hace). */
function capaDe(desde: string, especificador: string): string {
  if (!especificador.startsWith(".")) return "externo";
  const destino = relative(RAIZ, join(desde, "..", especificador)).split(sep);
  if (destino[0] === "compartido") return "compartido";
  if (destino[0] === "worker") return "worker";
  if (destino[0] === "panel" || destino[0] === "sitio") return `${destino[0]}/${destino[1]}`;
  return destino[0] ?? "?";
}

const reglas = (m: string): Record<string, string[]> => ({
  [`${m}/presentacion`]: [`${m}/presentacion`, `${m}/negocio`, "compartido", "externo"],
  [`${m}/negocio`]: [`${m}/negocio`, `${m}/datos`, "compartido"],
  [`${m}/datos`]: [`${m}/datos`, "compartido"],
});

const PERMITIDO: Record<string, string[]> = {
  ...reglas("panel"),
  ...reglas("sitio"),
  worker: ["worker", "compartido"],
  compartido: ["compartido"],
};

describe("estructura de carpetas", () => {
  test.each(["sitio", "panel", "compartido", "worker", "basedatos/migraciones", "pruebas"])("existe %s/", (carpeta) => {
    expect(existsSync(join(RAIZ, ...carpeta.split("/")))).toBe(true);
  });
});

describe("regla de capas", () => {
  for (const capa of Object.keys(PERMITIDO)) {
    const dir = join(RAIZ, ...capa.split("/"));
    test(`${capa} solo depende de: ${PERMITIDO[capa]!.join(", ")}`, () => {
      const violaciones: string[] = [];
      for (const archivo of archivosTs(dir)) {
        for (const imp of importsDe(archivo)) {
          const destino = capaDe(archivo, imp);
          if (!PERMITIDO[capa]!.includes(destino)) {
            violaciones.push(`${relative(RAIZ, archivo)} importa ${imp} (${destino})`);
          }
        }
      }
      expect(violaciones).toEqual([]);
    });
  }

  test("en sitio/ y panel/ solo la capa datos/ hace peticiones (fetch)", () => {
    const quienes = [...archivosTs(join(RAIZ, "panel")), ...archivosTs(join(RAIZ, "sitio"))]
      .filter((a) => /\bfetch\s*\(/.test(readFileSync(a, "utf8")))
      .map((a) => relative(RAIZ, a).split(sep).join("/"));
    for (const q of quienes) expect(q).toMatch(/^(sitio|panel)\/datos\//);
  });

  test("solo worker/ toca la base de datos (D1)", () => {
    const quienes = ["panel", "sitio", "compartido"]
      .flatMap((c) => archivosTs(join(RAIZ, c)))
      .filter((a) => /D1Database|\.prepare\s*\(|env\.DB\b/.test(readFileSync(a, "utf8")))
      .map((a) => relative(RAIZ, a).split(sep).join("/"));
    expect(quienes).toEqual([]);
  });

  test("ningún archivo del repositorio contiene una llave secreta", () => {
    const sospechosos = ["panel", "sitio", "compartido", "worker"].flatMap((c) => archivosTs(join(RAIZ, c))).filter((a) =>
      // llaves secretas de Supabase (sb_secret_…), tokens en formato JWT (eyJ…)
      // y secret keys de Turnstile (0x4AAAAAAA… largas, de más de 30 caracteres)
      /sb_secret_[A-Za-z0-9_-]{10,}|eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|0x4[A-Za-z0-9_-]{30,}/.test(readFileSync(a, "utf8")),
    );
    expect(sospechosos).toEqual([]);
  });
});
