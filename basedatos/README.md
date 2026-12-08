# basedatos/ · Cloudflare D1

La base de datos vive en **Cloudflare D1** (SQLite), en la misma cuenta
de Cloudflare que el sitio. Plan gratis: 5 GB.

```
basedatos/
└─ migraciones/   el esquema, en orden: 0001_…, 0002_…
   └─ huellas.json   huella de cada migración (para detectar ediciones)
```

## Cómo se aplica una migración

1. El PR que la trae se fusiona primero.
2. Cloudflare → **Storage & databases → D1 → celestya → Console**.
3. Abre el archivo de la migración en GitHub, cópialo **completo**, pégalo
   en la consola y dale **Execute**. Siempre en orden: 0001, 0002, 0003…
4. Avísale a Claude para revisar juntos que quedó bien.

**Una migración ya aplicada no se edita.** Si tiene un error, se corrige
con una nueva. `pruebas/basedatos.test.ts` compara cada migración con su
huella en `huellas.json` y falla si alguien la cambió.

## Reglas

- **Solo el Worker habla con la base.** El navegador nunca la ve: pide
  todo a rutas como `/api/catalogo`. Así nadie puede mandarle consultas
  propias desde la consola del navegador.
- **El público solo lee la vista `catalogo_publico`**: productos
  publicados, sin costos ni enlaces de compra.
- **Dinero en centavos** (enteros): $499.90 se guarda como `49990`.
- **Ningún precio por debajo del costo**: lo rechaza la base. Para bajar
  los dos, primero se baja el costo y luego el precio.
- **Dar de baja no borra**: `publicado = 0` oculta el producto y conserva
  su historial.

## Pruebas

`npm test` crea una base en memoria, le aplica todas las migraciones y
revisa estas reglas (`pruebas/basedatos.test.ts`). Corren solas en cada
PR dentro del check `verificar`.
