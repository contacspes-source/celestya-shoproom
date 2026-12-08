import { NOMBRE_TIENDA, WHATSAPP_NUMERO } from "../../compartido/config";
import { h } from "../../compartido/dom";
import type { ProductoPublico } from "../../compartido/tipos";
import { disponibles, enlaceWhatsApp, etiquetaModo, obtenerCatalogo, precioDe } from "../negocio/catalogo";

const pie = document.querySelector<HTMLElement>("#pie");
if (pie) pie.textContent = `© ${new Date().getFullYear()} ${NOMBRE_TIENDA}`;

function tarjeta(p: ProductoPublico): HTMLElement {
  const foto = p.foto
    ? h("img", { src: `/fotos/${p.foto}`, alt: p.nombre, loading: "lazy", width: 600, height: 600 })
    : h("div", { clase: "sin-foto", "aria-hidden": "true" }, p.nombre.slice(0, 1));
  const enlace = enlaceWhatsApp(WHATSAPP_NUMERO, p, disponibles(p)[0]);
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
          ? h("a", { clase: "boton", href: enlace, target: "_blank", rel: "noopener" }, p.modo === "existencia" ? "Lo quiero" : "Encargar")
          : null,
    ),
  );
}

async function iniciar() {
  const productos = await obtenerCatalogo();
  if (productos.length === 0) return; // sin productos: se queda la portada de "Muy pronto"

  document.body.classList.add("con-catalogo");
  const contacto = enlaceWhatsApp(WHATSAPP_NUMERO);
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
      h("section", { clase: "catalogo", "aria-label": "Catálogo" }, productos.map(tarjeta)),
      contacto ? h("a", { clase: "whatsapp-flotante", href: contacto, target: "_blank", rel: "noopener", "aria-label": "Escríbenos por WhatsApp" }, "WhatsApp") : null,
    ),
  );
}

void iniciar();
