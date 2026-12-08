# worker/ · rutas propias en Cloudflare

Casi todo el sitio son archivos estáticos que Cloudflare sirve solo.
Cuando exista el catálogo (**Fase 2**), aquí irá un Worker pequeño que
atiende dos rutas desde nuestra propia dirección:

| Ruta | Qué hace |
| --- | --- |
| `/api/catalogo` | Lee la vista pública del catálogo en Supabase |
| `/fotos/<archivo>` | Sirve las fotos del bucket `fotos` |

¿Por qué? Algunas redes (escuelas, oficinas, bloqueadores) bloquean
`*.supabase.co`. Pidiendo todo a nuestra dirección, el catálogo y las
fotos cargan igual.

Reglas: solo lee cosas públicas con la llave publicable, nunca escribe y
nunca usa llaves secretas. Solo puede importar de `worker/` y
`compartido/` (lo vigila `pruebas/arquitectura.test.ts`).

Mientras no exista, `wrangler.jsonc` solo publica `dist/`.
