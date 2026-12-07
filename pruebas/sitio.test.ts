import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { NOMBRE_TIENDA, TURNSTILE_SITE_KEY } from "../compartido/config";

const html = readFileSync(join(__dirname, "..", "sitio", "index.html"), "utf8");

describe("página próximamente", () => {
  test("muestra el nombre de la tienda en el texto alternativo del logo", () => {
    expect(html).toContain(`alt="${NOMBRE_TIENDA}"`);
  });

  test("usa el logo y el favicon de la marca", () => {
    expect(existsSync(join(__dirname, "..", "publico", "logo.svg"))).toBe(true);
    expect(existsSync(join(__dirname, "..", "publico", "favicon.svg"))).toBe(true);
    expect(html).toContain('src="/logo.svg"');
    expect(html).toContain('href="/favicon.svg"');
  });

  test("está en español y es adaptable a celular", () => {
    expect(html).toContain('<html lang="es">');
    expect(html).toContain('name="viewport"');
  });

  test("la site key de Turnstile tiene formato de llave pública", () => {
    // las site keys empiezan con 0x4 y son cortas; las secretas son mucho más largas
    expect(TURNSTILE_SITE_KEY).toMatch(/^0x4[A-Za-z0-9_-]{15,25}$/);
  });
});
