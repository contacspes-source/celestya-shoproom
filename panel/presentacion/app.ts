/**
 * Pantallas del panel. Solo dibuja y escucha clics: las reglas están en
 * negocio/panel.ts y las peticiones en datos/.
 *
 *   #/          → lista de productos
 *   #/nuevo     → formulario de producto nuevo
 *   #/catalogo  → categorías y marcas
 */
import { h } from "../../compartido/dom";
import type { CatalogoPanel } from "../../compartido/tipos";
import {
  aCentavos,
  claveDesde,
  guardarCategoria,
  guardarMarca,
  guardarProducto,
  margen,
  nombreDe,
  obtenerCatalogo,
  obtenerUsuario,
  resumen,
  type FormularioProducto,
} from "../negocio/panel";

const app = document.getElementById("app") as HTMLElement;
let catalogo: CatalogoPanel | null = null;
let avisoExito: string | null = null;

function mostrar(...nodos: Node[]) {
  app.replaceChildren(...nodos);
}

// ---------------------------------------------------------------- lista

function vistaLista(c: CatalogoPanel) {
  const titulo = h("div", { clase: "titulo" }, h("h1", null, "Productos"), h("a", { clase: "boton", href: "#/nuevo" }, "+ Nuevo producto"));
  const exito = avisoExito ? h("p", { clase: "exito", role: "status" }, avisoExito) : null;
  avisoExito = null;

  if (c.productos.length === 0) {
    return mostrar(titulo, ...(exito ? [exito] : []), h("p", { clase: "vacio" }, "Todavía no hay productos. Da de alta el primero."));
  }

  const filas = c.productos.map((p) => {
    const r = resumen(p);
    const marca = nombreDe(c.marcas, p.marcaId);
    const categoria = nombreDe(c.categorias, p.categoriaId);
    return h(
      "article",
      { clase: "fila" },
      h(
        "div",
        null,
        h("h2", null, p.nombre, h("span", { clase: `estado estado-${p.publicado ? "publicado" : "oculto"}` }, p.publicado ? "Publicado" : "Oculto")),
        h(
          "div",
          { clase: "detalle" },
          [categoria, marca, p.modo === "encargo" ? "Sobre pedido" : "En existencia", `${r.variantes} ${r.variantes === 1 ? "variante" : "variantes"}`]
            .filter(Boolean)
            .join(" · "),
        ),
      ),
      h("div", { clase: "cifras" }, h("strong", null, r.precio), h("span", { clase: "detalle" }, `Margen ${r.margen}`)),
    );
  });
  mostrar(titulo, ...(exito ? [exito] : []), h("div", { clase: "lista" }, filas));
}

// ---------------------------------------------------------- formulario

function campo(etiqueta: string, control: HTMLElement, ayuda?: string) {
  return h("label", null, etiqueta, control, ayuda ? h("span", { clase: "ayuda" }, ayuda) : null);
}

function filaVariante(lista: HTMLElement, inicial: { nombre?: string } = {}) {
  const nombre = h("input", { name: "v-nombre", required: true, maxlength: 80, value: inicial.nombre ?? "", placeholder: "Talla M · Negro" });
  const precio = h("input", { name: "v-precio", required: true, inputmode: "decimal", placeholder: "1,299" });
  const costo = h("input", { name: "v-costo", required: true, inputmode: "decimal", placeholder: "850" });
  const enlace = h("input", { name: "v-enlace", type: "url", placeholder: "https://…" });
  const sku = h("input", { name: "v-sku", maxlength: 60 });
  const upc = h("input", { name: "v-upc", inputmode: "numeric", maxlength: 14 });
  const disponible = h("input", { name: "v-disponible", type: "checkbox", checked: true });
  const textoMargen = h("span", { clase: "margen", "aria-live": "polite" });
  const quitar = h("button", { type: "button", clase: "boton boton-secundario boton-chico" }, "Quitar");

  const actualizarMargen = () => {
    const m = margen(aCentavos(precio.value), Number.isNaN(aCentavos(costo.value)) ? null : aCentavos(costo.value));
    textoMargen.textContent = m === null ? "" : `Margen ${m} %`;
    textoMargen.className = `margen ${m === null ? "" : m < 0 ? "margen-malo" : m < 20 ? "margen-bajo" : "margen-bueno"}`;
  };
  precio.addEventListener("input", actualizarMargen);
  costo.addEventListener("input", actualizarMargen);

  const caja = h(
    "div",
    { clase: "variante" },
    h("div", { clase: "variante-cabeza" }, h("span", { clase: "numero" }), textoMargen, quitar),
    h(
      "div",
      { clase: "campos" },
      campo("Nombre", nombre),
      campo("Precio de venta ($)", precio),
      campo("Costo ($)", costo, "No se muestra al público"),
      campo("Enlace de compra", enlace, "Opcional"),
      campo("SKU", sku, "Opcional"),
      campo("UPC", upc, "Opcional, 8 a 14 dígitos"),
    ),
    h("label", { clase: "opcion" }, disponible, "Disponible"),
  );
  quitar.addEventListener("click", () => {
    caja.remove();
    numerar(lista);
  });
  lista.append(caja);
  numerar(lista);
  return caja;
}

function numerar(lista: HTMLElement) {
  const cajas = [...lista.querySelectorAll<HTMLElement>(".variante")];
  cajas.forEach((c, i) => {
    (c.querySelector(".numero") as HTMLElement).textContent = `Variante ${i + 1}`;
    (c.querySelector("button") as HTMLButtonElement).hidden = cajas.length === 1;
  });
}

function leerFormulario(form: HTMLFormElement): FormularioProducto {
  const valor = (nombre: string) => (form.elements.namedItem(nombre) as HTMLInputElement | null)?.value ?? "";
  const modo = form.querySelector<HTMLInputElement>('input[name="modo"]:checked')?.value ?? "";
  const variantes = [...form.querySelectorAll<HTMLElement>(".variante")].map((c) => {
    const v = (n: string) => (c.querySelector(`[name="${n}"]`) as HTMLInputElement).value;
    return {
      nombre: v("v-nombre"),
      precio: v("v-precio"),
      costo: v("v-costo"),
      enlaceOrigen: v("v-enlace"),
      sku: v("v-sku"),
      upc: v("v-upc"),
      disponible: (c.querySelector('[name="v-disponible"]') as HTMLInputElement).checked,
    };
  });
  return {
    nombre: valor("nombre"),
    clave: valor("clave"),
    categoriaId: valor("categoria"),
    marcaId: valor("marca"),
    modo,
    descripcion: valor("descripcion"),
    pesoGramos: valor("peso"),
    publicado: (form.elements.namedItem("publicado") as HTMLInputElement).checked,
    variantes,
  };
}

function vistaNuevo(c: CatalogoPanel) {
  const titulo = h("div", { clase: "titulo" }, h("h1", null, "Nuevo producto"), h("a", { clase: "boton boton-secundario", href: "#/" }, "Volver"));
  if (c.categorias.length === 0) {
    return mostrar(
      titulo,
      h("p", { clase: "aviso" }, "Primero hace falta al menos una categoría (por ejemplo «Tenis» o «Perfumes»). ", h("a", { href: "#/catalogo" }, "Crear categorías")),
    );
  }

  const nombre = h("input", { name: "nombre", required: true, maxlength: 120, placeholder: "Tenis Nike Air Max 90" });
  const clave = h("input", { name: "clave", maxlength: 140, pattern: "[a-z0-9]+(-[a-z0-9]+)*", placeholder: "se llena sola" });
  let claveEditada = false;
  clave.addEventListener("input", () => (claveEditada = clave.value !== ""));
  nombre.addEventListener("input", () => {
    if (!claveEditada) clave.value = claveDesde(nombre.value);
  });

  const categoria = h(
    "select",
    { name: "categoria", required: true },
    h("option", { value: "" }, "Elige…"),
    c.categorias.map((x) => h("option", { value: x.id }, x.nombre)),
  );
  const marca = h("select", { name: "marca" }, h("option", { value: "" }, "Sin marca"), c.marcas.map((m) => h("option", { value: m.id }, m.nombre)));
  const modo = h(
    "div",
    { clase: "opciones", role: "radiogroup", "aria-label": "Modo de venta" },
    h("label", { clase: "opcion" }, h("input", { type: "radio", name: "modo", value: "encargo", checked: true }), "Sobre pedido (anticipo 50 %)"),
    h("label", { clase: "opcion" }, h("input", { type: "radio", name: "modo", value: "existencia" }), "En existencia"),
  );

  const variantes = h("div", { clase: "lista-variantes" });
  const agregar = h("button", { type: "button", clase: "boton boton-secundario" }, "+ Agregar variante");
  agregar.addEventListener("click", () => (filaVariante(variantes).querySelector("input") as HTMLInputElement).focus());
  filaVariante(variantes, { nombre: "Único" });

  const errores = h("ul", { clase: "errores", role: "alert", hidden: true });
  const guardar = h("button", { type: "submit", clase: "boton" }, "Guardar producto");

  const form = h(
    "form",
    { novalidate: true },
    errores,
    h(
      "fieldset",
      null,
      h("legend", null, "Producto"),
      h("div", { clase: "campos" }, campo("Nombre", nombre), campo("Clave para la dirección", clave, "Minúsculas y guiones")),
      h("div", { clase: "campos" }, campo("Categoría", categoria), campo("Marca", marca), campo("Peso (gramos)", h("input", { name: "peso", inputmode: "numeric" }), "Opcional, para envíos")),
      modo,
      campo("Descripción", h("textarea", { name: "descripcion", maxlength: 2000 }), "Opcional"),
      h("label", { clase: "opcion" }, h("input", { type: "checkbox", name: "publicado" }), "Publicar en la tienda al guardar"),
    ),
    h("fieldset", null, h("legend", null, "Variantes y precios"), variantes, h("div", null, agregar)),
    h("div", { clase: "acciones" }, h("a", { clase: "boton boton-secundario", href: "#/" }, "Cancelar"), guardar),
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    guardar.disabled = true;
    guardar.textContent = "Guardando…";
    const r = await guardarProducto(leerFormulario(form));
    guardar.disabled = false;
    guardar.textContent = "Guardar producto";
    if (r.ok) {
      avisoExito = `Listo: «${nombre.value.trim()}» quedó guardado.`;
      catalogo = null;
      location.hash = "#/";
      return;
    }
    errores.replaceChildren(...r.errores.map((t) => h("li", null, t)));
    errores.hidden = false;
    errores.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  mostrar(titulo, form);
  nombre.focus();
}

// -------------------------------------------------- categorías y marcas

function tarjetaAlta(
  tituloTexto: string,
  nombres: string[],
  placeholder: string,
  guardar: (nombre: string) => Promise<{ ok: true; id: number } | { ok: false; errores: string[] }>,
) {
  const entrada = h("input", { name: "nombre", maxlength: 80, placeholder, "aria-label": `Nombre de la nueva ${tituloTexto.toLowerCase().replace(/s$/, "")}` });
  const boton = h("button", { type: "submit", clase: "boton" }, "Agregar");
  const mensaje = h("p", { clase: "mensaje-chico", role: "status" });
  const form = h("form", { clase: "alta-rapida", novalidate: true }, entrada, boton);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    boton.disabled = true;
    const nombre = entrada.value.trim();
    const r = await guardar(entrada.value);
    boton.disabled = false;
    if (r.ok) {
      avisoExito = `«${nombre}» quedó agregada.`;
      catalogo = null;
      void dibujar();
      return;
    }
    mensaje.textContent = r.errores.join(" ");
    mensaje.className = "mensaje-chico error";
    entrada.focus();
  });
  const lista = h(
    "ul",
    { clase: "etiquetas" },
    nombres.length ? nombres.map((n) => h("li", null, n)) : h("li", { clase: "vacia" }, "Todavía no hay ninguna."),
  );
  return h("section", { clase: "tarjeta" }, h("h2", null, tituloTexto), lista, form, mensaje);
}

function vistaCatalogo(c: CatalogoPanel) {
  const exito = avisoExito ? h("p", { clase: "exito", role: "status" }, avisoExito) : null;
  avisoExito = null;
  mostrar(
    h("div", { clase: "titulo" }, h("h1", null, "Categorías y marcas")),
    ...(exito ? [exito] : []),
    h(
      "div",
      { clase: "dos-columnas" },
      tarjetaAlta("Categorías", c.categorias.map((x) => x.nombre), "Ej. Bolsas", guardarCategoria),
      tarjetaAlta("Marcas", c.marcas.map((m) => m.nombre), "Ej. Michael Kors", guardarMarca),
    ),
  );
}

// ---------------------------------------------------------- arranque

async function dibujar() {
  try {
    catalogo ??= await obtenerCatalogo();
  } catch {
    return mostrar(h("p", { clase: "aviso" }, "No se pudo cargar el panel. Revisa tu conexión y recarga la página."));
  }
  const ruta = location.hash === "#/nuevo" || location.hash === "#/catalogo" ? location.hash : "#/";
  for (const a of document.querySelectorAll<HTMLAnchorElement>(".menu a")) {
    if (a.getAttribute("href") === (ruta === "#/nuevo" ? "#/" : ruta)) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  if (ruta === "#/nuevo") vistaNuevo(catalogo);
  else if (ruta === "#/catalogo") vistaCatalogo(catalogo);
  else vistaLista(catalogo);
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", () => void dibujar());
void dibujar();
obtenerUsuario()
  .then((u) => ((document.getElementById("usuario") as HTMLElement).textContent = u.correo))
  .catch(() => {});
