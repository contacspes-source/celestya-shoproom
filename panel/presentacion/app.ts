/**
 * Pantallas del panel. Solo dibuja y escucha clics: las reglas están en
 * negocio/panel.ts y las peticiones en datos/.
 *
 *   #/          → lista de productos
 *   #/nuevo     → formulario de producto nuevo
 *   #/editar/7  → el mismo formulario, lleno con el producto 7
 *   #/catalogo  → categorías y marcas
 */
import { h } from "../../compartido/dom";
import type { CatalogoPanel, ProductoPanel } from "../../compartido/tipos";
import { prepararFoto } from "./foto";
import {
  aCentavos,
  borrarFoto,
  claveDesde,
  formularioDe,
  guardarCategoria,
  guardarFoto,
  guardarMarca,
  guardarProducto,
  margen,
  nombreDe,
  obtenerCatalogo,
  obtenerUsuario,
  resumen,
  primeraImagen,
  validarArchivoFoto,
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
      p.foto
        ? h("img", { clase: "miniatura", src: `/fotos/${p.foto}`, alt: "", width: 56, height: 56, loading: "lazy" })
        : h("div", { clase: "miniatura sin-foto", "aria-hidden": "true" }, p.nombre.slice(0, 1)),
      h(
        "div",
        null,
        h("h2", null, h("a", { href: `#/editar/${p.id}`, clase: "enlace-producto" }, p.nombre), h("span", { clase: `estado estado-${p.publicado ? "publicado" : "oculto"}` }, p.publicado ? "Publicado" : "Oculto")),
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

type VarianteFormulario = FormularioProducto["variantes"][number];

function filaVariante(lista: HTMLElement, inicial: Partial<VarianteFormulario> = {}) {
  const nombre = h("input", { name: "v-nombre", required: true, maxlength: 80, value: inicial.nombre ?? "", placeholder: "Talla M · Negro" });
  const precio = h("input", { name: "v-precio", required: true, inputmode: "decimal", placeholder: "1,299", value: inicial.precio ?? "" });
  const costo = h("input", { name: "v-costo", required: true, inputmode: "decimal", placeholder: "850", value: inicial.costo ?? "" });
  const enlace = h("input", { name: "v-enlace", type: "url", placeholder: "https://…", value: inicial.enlaceOrigen ?? "" });
  const sku = h("input", { name: "v-sku", maxlength: 60, value: inicial.sku ?? "" });
  const upc = h("input", { name: "v-upc", inputmode: "numeric", maxlength: 14, value: inicial.upc ?? "" });
  const disponible = h("input", { name: "v-disponible", type: "checkbox", checked: inicial.disponible ?? true });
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
    { clase: "variante", "data-id": inicial.id ?? "" },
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
  actualizarMargen();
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
      id: c.dataset.id ?? "",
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

/** Sección de foto (solo al editar: el producto ya existe y tiene id). */
// solo una pantalla escucha "pegar" a la vez
let pegarActivo: (e: ClipboardEvent) => void = () => {};

// si sueltas una foto fuera del recuadro, que el navegador no la abra (perderías el formulario)
for (const tipo of ["dragover", "drop"] as const) {
  window.addEventListener(tipo, (e) => {
    if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
  });
}

function seccionFoto(p: ProductoPanel) {
  const vista = h("div", { clase: "foto-vista" });
  const dibujarVista = () => {
    vista.replaceChildren(
      p.foto ? h("img", { src: `/fotos/${p.foto}`, alt: `Foto de ${p.nombre}`, width: 600, height: 600 }) : h("span", null, "Sin foto"),
    );
    quitar.hidden = !p.foto;
  };
  const archivo = h("input", { type: "file", accept: "image/*", clase: "oculto", id: "archivo-foto" });
  const elegir = h("label", { for: "archivo-foto", clase: "boton boton-secundario" }, "Elegir foto");
  const quitar = h("button", { type: "button", clase: "boton boton-secundario" }, "Quitar foto");
  const mensaje = h("p", { clase: "mensaje-chico", role: "status" });
  const avisar = (texto: string, tipo: "ok" | "error" | "" = "") => {
    mensaje.textContent = texto;
    mensaje.className = `mensaje-chico ${tipo}`;
  };

  let ocupado = false;
  const subir = async (f: File) => {
    if (ocupado) return;
    const problema = validarArchivoFoto(f.type, f.size);
    if (problema) return avisar(problema, "error");
    ocupado = true;
    zona.classList.add("subiendo");
    avisar("Preparando y subiendo la foto…");
    try {
      let lista: Blob;
      try {
        lista = await prepararFoto(f);
      } catch {
        return avisar("No pude abrir esa imagen. Prueba con una foto JPG o PNG.", "error");
      }
      const r = await guardarFoto(p.id, lista);
      if (!r.ok) return avisar(r.errores.join(" "), "error");
      p.foto = r.foto;
      dibujarVista();
      avisar(`Listo: foto guardada (${Math.round(lista.size / 1024)} KB).`, "ok");
    } finally {
      ocupado = false;
      zona.classList.remove("subiendo");
    }
  };

  archivo.addEventListener("change", () => {
    const f = archivo.files?.[0];
    archivo.value = "";
    if (f) void subir(f);
  });

  // arrastrar y soltar sobre el recuadro de la foto
  const zona = h("fieldset", { clase: "zona-foto" });
  const traeArchivos = (e: DragEvent) => e.dataTransfer?.types.includes("Files") ?? false;
  zona.addEventListener("dragover", (e) => {
    if (!traeArchivos(e)) return;
    e.preventDefault();
    zona.classList.add("arrastrando");
  });
  zona.addEventListener("dragleave", (e) => {
    if (!zona.contains(e.relatedTarget as Node | null)) zona.classList.remove("arrastrando");
  });
  zona.addEventListener("drop", (e) => {
    if (!traeArchivos(e)) return;
    e.preventDefault();
    zona.classList.remove("arrastrando");
    const f = primeraImagen(e.dataTransfer?.files ?? []);
    if (f) void subir(f);
    else avisar("Eso no es una imagen. Arrastra una foto JPG, PNG o WebP.", "error");
  });

  // pegar con Ctrl+V (o Cmd+V) una imagen copiada
  const alPegar = (e: ClipboardEvent) => {
    if (!zona.isConnected) return document.removeEventListener("paste", alPegar);
    const f = primeraImagen(e.clipboardData?.files ?? []);
    if (!f) return; // si es texto, se pega normal en el campo
    e.preventDefault();
    void subir(f);
  };
  document.removeEventListener("paste", pegarActivo);
  pegarActivo = alPegar;
  document.addEventListener("paste", alPegar);

  quitar.addEventListener("click", async () => {
    avisar("Quitando la foto…");
    const r = await borrarFoto(p.id);
    if (!r.ok) return avisar(r.errores.join(" "), "error");
    p.foto = null;
    dibujarVista();
    avisar("Foto quitada.", "ok");
  });

  dibujarVista();
  zona.append(
    h("legend", null, "Foto"),
    h("div", { clase: "foto" }, vista, h("div", { clase: "foto-acciones" }, h("div", { clase: "acciones-izq" }, elegir, quitar), archivo, mensaje, h("p", { clase: "ayuda" }, "También puedes arrastrar una foto a este recuadro o pegarla con Ctrl+V (Cmd+V en Mac). Se guarda sola, se achica a 1200 px y se convierte a WebP para que la tienda cargue rápido."))),
  );
  return zona;
}

function vistaFormulario(c: CatalogoPanel, existente: ProductoPanel | null = null) {
  const inicial = existente ? formularioDe(existente) : null;
  const titulo = h(
    "div",
    { clase: "titulo" },
    h("h1", null, existente ? "Editar producto" : "Nuevo producto"),
    h("a", { clase: "boton boton-secundario", href: "#/" }, "Volver"),
  );
  if (c.categorias.length === 0) {
    return mostrar(
      titulo,
      h("p", { clase: "aviso" }, "Primero hace falta al menos una categoría (por ejemplo «Tenis» o «Perfumes»). ", h("a", { href: "#/catalogo" }, "Crear categorías")),
    );
  }

  const nombre = h("input", { name: "nombre", required: true, maxlength: 120, placeholder: "Tenis Nike Air Max 90", value: inicial?.nombre ?? "" });
  const clave = h("input", { name: "clave", maxlength: 140, pattern: "[a-z0-9]+(-[a-z0-9]+)*", placeholder: "se llena sola", value: inicial?.clave ?? "" });
  // al editar, la clave no cambia sola (cambiarla cambia la dirección del producto)
  let claveEditada = existente !== null;
  clave.addEventListener("input", () => (claveEditada = clave.value !== ""));
  nombre.addEventListener("input", () => {
    if (!claveEditada) clave.value = claveDesde(nombre.value);
  });

  const categoria = h(
    "select",
    { name: "categoria", required: true },
    h("option", { value: "" }, "Elige…"),
    c.categorias.map((x) => h("option", { value: x.id, selected: inicial?.categoriaId === String(x.id) }, x.nombre)),
  );
  const marca = h(
    "select",
    { name: "marca" },
    h("option", { value: "" }, "Sin marca"),
    c.marcas.map((m) => h("option", { value: m.id, selected: inicial?.marcaId === String(m.id) }, m.nombre)),
  );
  const enExistencia = inicial?.modo === "existencia";
  const modo = h(
    "div",
    { clase: "opciones", role: "radiogroup", "aria-label": "Modo de venta" },
    h("label", { clase: "opcion" }, h("input", { type: "radio", name: "modo", value: "encargo", checked: !enExistencia }), "Sobre pedido (anticipo 50 %)"),
    h("label", { clase: "opcion" }, h("input", { type: "radio", name: "modo", value: "existencia", checked: enExistencia }), "En existencia"),
  );

  const variantes = h("div", { clase: "lista-variantes" });
  const agregar = h("button", { type: "button", clase: "boton boton-secundario" }, "+ Agregar variante");
  agregar.addEventListener("click", () => (filaVariante(variantes).querySelector("input") as HTMLInputElement).focus());
  if (inicial && inicial.variantes.length) for (const v of inicial.variantes) filaVariante(variantes, v);
  else filaVariante(variantes, { nombre: "Único" });

  const errores = h("ul", { clase: "errores", role: "alert", hidden: true });
  const textoGuardar = existente ? "Guardar cambios" : "Guardar producto";
  const guardar = h("button", { type: "submit", clase: "boton" }, textoGuardar);

  const form = h(
    "form",
    { novalidate: true },
    errores,
    existente ? seccionFoto(existente) : null,
    h(
      "fieldset",
      null,
      h("legend", null, "Producto"),
      h("div", { clase: "campos" }, campo("Nombre", nombre), campo("Clave para la dirección", clave, "Minúsculas y guiones")),
      h("div", { clase: "campos" }, campo("Categoría", categoria), campo("Marca", marca), campo("Peso (gramos)", h("input", { name: "peso", inputmode: "numeric", value: inicial?.pesoGramos ?? "" }), "Opcional, para envíos")),
      modo,
      campo("Descripción", h("textarea", { name: "descripcion", maxlength: 2000 }, inicial?.descripcion ?? ""), "Opcional"),
      h("label", { clase: "opcion" }, h("input", { type: "checkbox", name: "publicado", checked: inicial?.publicado ?? false }), existente ? "Publicado en la tienda" : "Publicar en la tienda al guardar"),
    ),
    h("fieldset", null, h("legend", null, "Variantes y precios"), variantes, h("div", null, agregar)),
    h("div", { clase: "acciones" }, h("a", { clase: "boton boton-secundario", href: "#/" }, "Cancelar"), guardar),
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    guardar.disabled = true;
    guardar.textContent = "Guardando…";
    const r = await guardarProducto(leerFormulario(form), existente?.id ?? null);
    guardar.disabled = false;
    guardar.textContent = textoGuardar;
    if (r.ok) {
      catalogo = null;
      if (existente) {
        avisoExito = `Listo: «${nombre.value.trim()}» quedó actualizado.`;
        location.hash = "#/";
      } else {
        // recién creado: lo abrimos para que le pongas foto
        avisoExito = `Listo: «${nombre.value.trim()}» quedó guardado. Ahora puedes agregarle una foto.`;
        location.hash = `#/editar/${r.id}`;
      }
      return;
    }
    errores.replaceChildren(...r.errores.map((t) => h("li", null, t)));
    errores.hidden = false;
    errores.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  const exito = avisoExito ? h("p", { clase: "exito", role: "status" }, avisoExito) : null;
  avisoExito = null;
  mostrar(titulo, ...(exito ? [exito] : []), form);
  if (!existente) nombre.focus();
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
  const editar = /^#\/editar\/(\d+)$/.exec(location.hash);
  const ruta = editar ? "#/editar" : location.hash === "#/nuevo" || location.hash === "#/catalogo" ? location.hash : "#/";
  for (const a of document.querySelectorAll<HTMLAnchorElement>(".menu a")) {
    if (a.getAttribute("href") === (ruta === "#/catalogo" ? ruta : "#/")) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  if (editar) {
    const p = catalogo.productos.find((x) => x.id === Number(editar[1]));
    if (p) vistaFormulario(catalogo, p);
    else mostrar(h("p", { clase: "aviso" }, "Ese producto ya no existe. ", h("a", { href: "#/" }, "Volver a la lista")));
  } else if (ruta === "#/nuevo") vistaFormulario(catalogo);
  else if (ruta === "#/catalogo") vistaCatalogo(catalogo);
  else vistaLista(catalogo);
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", () => void dibujar());
void dibujar();
obtenerUsuario()
  .then((u) => ((document.getElementById("usuario") as HTMLElement).textContent = u.correo))
  .catch(() => {});
