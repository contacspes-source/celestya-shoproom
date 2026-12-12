# Celestya Shoproom

Tienda de productos traídos de EE. UU. a México.
Sitio: https://celestya-shoproom.com
(también responde en https://celestya-shoproom.contacspes.workers.dev)

## Estructura

```
sitio/        presentacion → negocio → datos   (tienda pública)
panel/        presentacion → negocio → datos   (administración, Fase 3)
compartido/   tipos y configuración pública
worker/       único que habla con la base: /api/catalogo y /fotos/* (Fase 2)
basedatos/    migraciones de Cloudflare D1, en orden (nunca se editan)
pruebas/      pruebas de Vitest, incluida arquitectura.test.ts
docs/         SEGURIDAD.md y capturas
```

- **Presentación** solo llama a **negocio**; **datos** es el único lugar
  que pide información al Worker, y el Worker es el único que toca la
  base. `pruebas/arquitectura.test.ts` lo vigila.
- La seguridad vive en el servidor (Worker + reglas de la base), nunca en
  el navegador. Ver
  [docs/SEGURIDAD.md](docs/SEGURIDAD.md).

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | Sitio en http://localhost:5174 |
| `npm test` | Pruebas |
| `npm run build` | Tipos + pruebas + compilación (lo que corre Cloudflare) |
