# panel/ · administración

Panel de administración en `celestya-shoproom.com/panel/`: lista de
productos con precio y margen, y alta de productos con sus variantes.
Después: editar, categorías/marcas, fotos, ventas y encargos.

Solo entra quien pasa Cloudflare Access; además el Worker revisa el pase
en cada petición (`worker/acceso.ts`). Se compila aparte del sitio
(`panel/vite.config.ts` → `dist/panel/`). Para verlo en tu compu:
`npm run dev:panel` (sin Worker, la API no responde).

Usa las mismas tres capas que el sitio, y `pruebas/arquitectura.test.ts`
las vigila:

```
panel/
├─ presentacion/   pantallas: solo llaman a negocio/
├─ negocio/        reglas (precios, validación, estados): no sabe qué es HTML
└─ datos/          repositorios: el único lugar que pide datos al Worker (`/api/…`)
```

El panel **nunca** importa código de `sitio/` (ni al revés). Lo que
compartan va en `compartido/`.
