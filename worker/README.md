# worker/ · el único que habla con la base

Casi todo el sitio son archivos estáticos que Cloudflare sirve solo.
El Worker atiende las rutas que necesitan datos o un candado:

| Ruta | Qué hace |
| --- | --- |
| `/api/catalogo` | Lee la vista `catalogo_publico` de la base D1 (sin costos) |
| `/fotos/<archivo>` | Sirve las fotos guardadas en R2 (`fotos.ts`) |
| `/panel/api/productos/<id>/foto` | Sube (POST) o quita (DELETE) la foto de un producto |
| `/panel`, `/panel/…` | Panel y su API (`/panel/api/…`). Solo con pase válido de Cloudflare Access (`acceso.ts`) |
| `/panel/api/yo` | Correo de quien entró al panel |

Reglas:

- Es el **único** código que toca la base (D1) y las fotos (R2). El
  navegador nunca habla con ellas directo.
- Las rutas públicas solo leen; nunca devuelven costos.
- Solo puede importar de `worker/` y `compartido/`.

`pruebas/arquitectura.test.ts` vigila estas reglas. El Worker ya está conectado (ver `wrangler.jsonc`).
