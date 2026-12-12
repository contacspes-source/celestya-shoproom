import { INSTAGRAM_USUARIO, NOMBRE_TIENDA, WHATSAPP_NUMERO } from "../../compartido/config";
import { h } from "../../compartido/dom";
import type { ProductoPublico } from "../../compartido/tipos";
import {
  contacto,
  disponibles,
  escribirFiltros,
  etiquetaModo,
  filtrar,
  leerFiltros,
  obtenerCatalogo,
  opciones,
  precioDe,
  type Filtros,
  type Opcion,
} from "../negocio/catalogo";

const derechos = document.querySelector<HTMLElement>("#derechos");
if (derechos) derechos.textContent = `© ${new Date().getFullYear()} ${NOMBRE_TIENDA}`;

function tarjeta(p: ProductoPublico): HTMLElement {
  const foto = p.foto
    ? h("img", { src: `/fotos/${p.foto}`, alt: p.nombre, loading: "lazy", width: 600, height: 600 })
    : h("div", { clase: "sin-foto", "aria-hidden": "true" }, p.nombre.slice(0, 1));
  const enlace = contacto(WHATSAPP_NUMERO, INSTAGRAM_USUARIO, p, disponibles(p)[0]);
  const hayDisponibles = disponibles(p).length > 0;
  return h(
    "article",
    { clase: "producto" },
    h("div", { clase: "producto-foto" }, foto, h("span", { clase: `modo modo-${p.modo}` }, etiquetaModo(p))),
    h(
      "div",
      { clase: "producto-info" },
      p.marca ? h("p", { clase: "marca" }, p.marca) : null,
      h("h2", null, p.nombre),
      h("p", { clase: "precio" }, precioDe(p)),
      p.variantes.length > 1 || p.variantes[0]?.nombre !== "Único"
        ? h(
            "ul",
            { clase: "variantes", "aria-label": "Opciones" },
            p.variantes.map((v) => h("li", { clase: v.disponible ? "" : "agotada" }, v.nombre)),
          )
        : null,
      !hayDisponibles
        ? h("p", { clase: "agotado" }, "Agotado por ahora")
        : enlace
          ? h(
              "a",
              {
                clase: "boton",
                href: enlace.url,
                target: "_blank",
                rel: "noopener",
                "aria-label": enlace.canal === "instagram" ? `Preguntar por ${p.nombre} en Instagram` : null,
              },
              enlace.canal === "instagram" ? "Preguntar" : p.modo === "existencia" ? "Lo quiero" : "Encargar",
            )
          : null,
    ),
  );
}

function selector(nombre: string, etiqueta: string, lista: Opcion[], valor: string | null): HTMLSelectElement {
  const sel = h(
    "select",
    { name: nombre, "aria-label": etiqueta },
    h("option", { value: "" }, etiqueta),
    lista.map((o) => h("option", { value: o.clave, selected: o.clave === valor }, `${o.nombre} (${o.cuantos})`)),
  );
  return sel;
}

function barraDeFiltros(productos: ProductoPublico[], f: Filtros, cambiar: (f: Filtros) => void): HTMLElement {
  const { categorias, marcas } = opciones(productos);
  const cat = selector("categoria", "Todas las categorías", categorias, f.categoria);
  cat.addEventListener("change", () => cambiar({ ...f, categoria: cat.value || null }));
  const mar = marcas.length > 0 ? selector("marca", "Todas las marcas", marcas, f.marca) : null;
  mar?.addEventListener("change", () => cambiar({ ...f, marca: mar.value || null }));

  const modos: [Filtros["modo"], string][] = [
    [null, "Todo"],
    ["existencia", "Disponible ya"],
    ["encargo", "Por encargo"],
  ];
  const botones = modos.map(([modo, texto]) => {
    const b = h("button", { type: "button", clase: "chip", "aria-pressed": f.modo === modo ? "true" : "false" }, texto);
    b.addEventListener("click", () => cambiar({ ...f, modo }));
    return b;
  });
  return h(
    "div",
    { clase: "filtros", role: "search", "aria-label": "Filtrar el catálogo" },
    h("div", { clase: "chips", role: "group", "aria-label": "Modo de venta" }, botones),
    cat,
    mar,
  );
}

function pintar(contenedor: HTMLElement, productos: ProductoPublico[], f: Filtros) {
  const cambiar = (nuevo: Filtros) => {
    history.replaceState(null, "", `${location.pathname}${escribirFiltros(nuevo)}`);
    pintar(contenedor, productos, nuevo);
  };
  const visibles = filtrar(productos, f);
  contenedor.replaceChildren(
    barraDeFiltros(productos, f, cambiar),
    visibles.length > 0
      ? h("section", { clase: "catalogo", "aria-label": "Catálogo" }, visibles.map(tarjeta))
      : (() => {
          const quitar = h("button", { type: "button", clase: "boton" }, "Ver todo el catálogo");
          quitar.addEventListener("click", () => cambiar({ categoria: null, marca: null, modo: null }));
          return h("div", { clase: "vacio" }, h("p", null, "No hay productos con estos filtros."), quitar);
        })(),
  );
}

async function iniciar() {
  const productos = await obtenerCatalogo();
  if (productos.length === 0) return; // sin productos: se queda la portada de "Muy pronto"

  document.body.classList.add("con-catalogo");
  const general = contacto(WHATSAPP_NUMERO, INSTAGRAM_USUARIO);
  const contenido = h("div", { clase: "contenido" });
  document.querySelector("main")?.replaceWith(
    h(
      "main",
      { clase: "tienda" },
      h(
        "header",
        { clase: "encabezado" },
        h("h1", null, h("img", { clase: "logo", src: "/logo.svg", alt: NOMBRE_TIENDA, width: 1146, height: 627 })),
        h("p", { clase: "lema" }, "Productos traídos de Estados Unidos a México."),
      ),
      contenido,
      general
        ? h(
            "a",
            {
              clase: `contacto-flotante contacto-${general.canal}`,
              href: general.url,
              target: "_blank",
              rel: "noopener",
              "aria-label": general.canal === "whatsapp" ? "Escríbenos por WhatsApp" : "Escríbenos por Instagram",
            },
            general.canal === "whatsapp" ? "WhatsApp" : "Instagram",
          )
        : null,
    ),
  );
  pintar(contenido, productos, leerFiltros(location.search));
}

void iniciar();
