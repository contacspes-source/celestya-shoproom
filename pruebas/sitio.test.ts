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

describe("términos y aviso de privacidad", () => {
  const leer = (n: string) => readFileSync(join(__dirname, "..", "sitio", n), "utf8");

  test("la portada enlaza a las dos páginas", () => {
    expect(html).toContain('href="/terminos.html"');
    expect(html).toContain('href="/privacidad.html"');
  });

  test.each(["terminos.html", "privacidad.html"])("%s existe, está en español y da el correo de contacto", (n) => {
    const pagina = leer(n);
    expect(pagina).toContain('<html lang="es">');
    expect(pagina).toContain("mailto:contacspes@gmail.com");
  });

  test("los términos dicen el anticipo y la regla de cancelación", () => {
    const t = leer("terminos.html");
    expect(t).toContain("anticipo del 50 %");
    expect(t).toMatch(/Antes de que compremos[\s\S]*devolvemos el anticipo completo/);
  });

  test("el aviso de privacidad explica los derechos ARCO", () => {
    expect(leer("privacidad.html")).toMatch(/ARCO/);
  });

  test("se compilan las tres páginas", () => {
    const config = readFileSync(join(__dirname, "..", "sitio", "vite.config.ts"), "utf8");
    for (const n of ["index.html", "terminos.html", "privacidad.html"]) expect(config).toContain(n);
  });
});
