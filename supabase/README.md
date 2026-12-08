# supabase/ · base de datos

Base del sitio y del panel. PostgreSQL en Supabase, con reglas por fila
(RLS) desde la primera tabla.

```
supabase/
├─ migrations/   el esquema, en orden; NUNCA se edita una ya aplicada
├─ aplicar/      copia lista para pegar en el SQL Editor (aplicar-0NN.sql)
└─ pruebas/      seguridad.sql: se corre después de cada migración
```

## Cómo se aplica una migración

1. El PR que la trae se fusiona primero.
2. Supabase → **SQL Editor** → *New query* → pega `aplicar/aplicar-0NN.sql`
   completo → **Run**. Siempre en orden: 001, 002, 003…
3. Pega `pruebas/seguridad.sql` → **Run**. Todas las filas deben decir `OK`.
4. Avísale a Claude: revisa con consultas de solo lectura que quedó bien.

**Una migración ya aplicada no se edita.** Si tiene un error, se corrige
con una nueva. Así el historial cuenta lo que realmente pasó.

## Las llaves

- **Llave publicable** (`sb_publishable_…`): puede ir en el código. Es
  pública por diseño; lo que limita lo que se puede hacer con ella son
  las políticas RLS, y `seguridad.sql` lo comprueba.
- **Llave secreta / `service_role`**: se salta todas las reglas. **Nunca**
  va en este repositorio ni en un chat. Si se filtra, rótala en Supabase →
  Project Settings → API Keys.
