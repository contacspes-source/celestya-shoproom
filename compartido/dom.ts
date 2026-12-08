/**
 * Crear elementos del DOM sin innerHTML. Todo el texto entra con
 * textContent, así que un nombre como "<script>" se muestra como texto
 * y nunca se ejecuta. Lo usan el sitio y el panel.
 */

type Hijo = Node | string | number | null | undefined | false;
export type Props = Record<string, string | number | boolean | null | undefined> & { clase?: string };

export function h<K extends keyof HTMLElementTagNameMap>(
  etiqueta: K,
  props: Props | null = null,
  ...hijos: (Hijo | Hijo[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(etiqueta);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "clase") el.className = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const hijo of hijos.flat()) {
    if (hijo === null || hijo === undefined || hijo === false) continue;
    el.append(hijo instanceof Node ? hijo : document.createTextNode(String(hijo)));
  }
  return el;
}
