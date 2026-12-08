/**
 * Punto de entrada del Worker. Cloudflare trata cada `export` de este
 * archivo como un servicio, así que aquí solo va el `default`; la lógica
 * (y lo que se prueba) vive en manejador.ts.
 */
import { manejar, type Entorno } from "./manejador";

export default {
  fetch(peticion: Request, entorno: Entorno): Promise<Response> {
    return manejar(peticion, entorno);
  },
};
