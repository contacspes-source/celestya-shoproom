# worker/ · el único que habla con la base

Casi todo el sitio son archivos estáticos que Cloudflare sirve solo.
Cuando exista el catálogo (**Fase 2**), aquí irá un Worker pequeño que
atiende las rutas que necesitan datos:

| Ruta | Qué hace |
| --- | --- |
| `/api/catalogo` | Lee la vista `catalogo_publico` de la base D1 (sin costos) |
| `/fotos/<archivo>` | Sirve las fotos guardadas en R2 |
| `/panel/api/…` | Lo que usa el panel; protegido por Cloudflare Access (Fase 3) |

Reglas:

- Es el **único** código que toca la base (D1) y las fotos (R2). El
  navegador nunca habla con ellas directo.
- Las rutas públicas solo leen; nunca devuelven costos.
- Solo puede importar de `worker/` y `compartido/`.

`pruebas/arquitectura.test.ts` vigila estas reglas. Mientras no exista,
`wrangler.jsonc` solo publica `dist/`.
