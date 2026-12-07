import { NOMBRE_TIENDA } from "../../compartido/config";

// Página "próximamente": pone el nombre y el año actual en el pie.
const pie = document.querySelector<HTMLElement>("#pie");
if (pie) pie.textContent = `© ${new Date().getFullYear()} ${NOMBRE_TIENDA}`;
