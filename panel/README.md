# panel/ · administración

Aquí vivirá el panel de administración (alta de productos, ventas,
encargos, reportes). Se construye en la **Fase 3**.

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
