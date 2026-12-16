# Seguridad · Celestya Shoproom

De qué nos protegemos, cómo, y **qué tienes que configurar tú** fuera del
código (en Cloudflare). Vuelve a este documento cada vez que toques
cuentas, permisos o la base.

## 1. La idea central: el navegador no es de confianza

Todo lo que corre en el sitio y en el panel lo puede leer y cambiar
cualquiera con la consola del navegador (F12). Por eso ninguna regla
importante vive ahí: viven en el servidor.

```
 Navegador (sitio / panel)       Cloudflare
 ┌──────────────────────┐       ┌───────────────────────────────┐
 │ validaciones de UX   │       │ Access: solo tú entras a      │
 │ (ahorran una llamada,│       │   /panel (correo + código)    │
 │  no protegen nada)   │ ────► ├───────────────────────────────┤
 │                      │ /api  │ Worker: único que toca la     │
 │ nunca ve la base     │       │   base; rutas públicas solo   │
 │ ni ninguna llave     │       │   leen y nunca dan costos     │
 └──────────────────────┘       ├───────────────────────────────┤
                                │ D1 (base): CHECK y triggers   │
                                │   rechazan datos inválidos y  │
                                │   precios bajo el costo       │
                                └───────────────────────────────┘
```

1. **La base no se expone.** D1 no tiene dirección pública: solo el
   Worker la puede usar. Nadie puede mandarle consultas desde el
   navegador.
2. **El Worker decide qué sale.** Las rutas públicas (`/api/catalogo`)
   solo leen la vista `catalogo_publico`, que no tiene costos ni enlaces
   de compra. Las rutas del panel exigen la sesión de Cloudflare Access.
3. **La base se defiende sola.** Aunque el Worker tuviera un error, la
   base rechaza precios bajo el costo, claves mal formadas, fotos con
   rutas raras, etc.

`pruebas/basedatos.test.ts` y `pruebas/arquitectura.test.ts` son la
evidencia de que esto se cumple, y corren en cada PR.

## 2. Lo que nunca va al repositorio ni a un chat

| Qué | Dónde vive |
| --- | --- |
| Contraseña de tu cuenta de Cloudflare | Tu gestor de contraseñas, con verificación en dos pasos |
| Tokens de API de Cloudflare | En ningún lado del código; si alguno se necesita, va como *secret* del Worker en el panel de Cloudflare |
| Secret key de Turnstile | Solo como *secret* del Worker (cuando haya formularios) |
| Datos de tarjeta | En ningún lado |

`pruebas/arquitectura.test.ts` falla si alguien sube por error algo con
forma de llave secreta.

Lo que **sí** es público y puede ir en el código: la site key de
Turnstile (`compartido/config.ts`) y el ID de la base D1
(`wrangler.jsonc`), que sin acceso a tu cuenta no sirve de nada.

## 3. Configuración en Cloudflare (checklist)

### 3.1 Base de datos

- [x] D1 → base `celestya` creada.
- [x] Migraciones aplicadas en orden desde la consola de D1 (ver
  `basedatos/README.md`).

### 3.2 Turnstile

- [x] Widget creado, modo **Managed**. Hostnames: `celestya-shoproom.com`,
  `www.celestya-shoproom.com`, `celestya-shoproom.contacspes.workers.dev` y
  `localhost`. Site key en `compartido/config.ts`.
- [ ] Cuando haya formularios (registro, cotizador), la secret key se
  guarda como *secret* del Worker y el Worker la verifica.

Si algún día cambias el widget, cambia **las dos llaves juntas**.

### 3.3 Dominio

- [x] `celestya-shoproom.com` y `www.celestya-shoproom.com` conectados al
  Worker como *Custom domain* (Cloudflare pone el certificado https solo).

### 3.4 Panel (Fase 3)

- [x] Cloudflare **Zero Trust → Access → Applications → Add an
  application → Self-hosted**. Dominio `celestya-shoproom.com`, ruta
  `panel` (cubre `/panel` y todo lo de abajo, incluida `/panel/api/…`).
  Repetir para `www.celestya-shoproom.com`. Política **Allow** con solo
  tu correo; inicio de sesión con código por correo (*One-time PIN*).
  Gratis hasta 50 personas.
- [x] Copiar dos valores **públicos** a `wrangler.jsonc` → `vars`:
  `ACCESS_EQUIPO` (tu *team domain*,
  `https://<equipo>.cloudflareaccess.com`) y `ACCESS_AUD` (el
  *Application Audience (AUD) Tag* de la aplicación, 64 caracteres).
- [x] El Worker revisa en cada ruta del panel el pase que pone Access
  (`Cf-Access-Jwt-Assertion`): firma RS256 con las llaves de tu equipo,
  emisor, AUD y vigencia (`worker/acceso.ts`). Sin pase válido responde
  **403**; sin `ACCESS_EQUIPO`/`ACCESS_AUD` responde **503**. Así, aunque
  alguien llegue por `*.workers.dev` (donde Access no está), la puerta
  sigue cerrada.

### 3.5 Fotos (cuando haya productos)

- [x] R2 → bucket `celestya-fotos`, privado (sin acceso público directo).
  El Worker lo usa por *binding* (`FOTOS`), sin llaves.
- [x] El Worker las sirve en `/fotos/<archivo>`: solo nombres con el
  formato de la base (sin `/` ni `..`), caché de un año (cada foto nueva
  tiene nombre nuevo).
- [x] Solo el panel puede subirlas (`/panel/api/productos/<id>/foto`,
  detrás de Access y con revisión de origen). Solo WebP, JPG o PNG de
  hasta 5 MB, revisando los primeros bytes del archivo (un SVG o HTML
  disfrazado se rechaza). Al reemplazar o quitar una foto, la anterior se
  borra de R2.

### 3.6 Tu cuenta

- Contraseña **larga y única** (16+ caracteres, en un gestor de
  contraseñas) y **verificación en dos pasos** en Cloudflare y GitHub.
  Esas dos cuentas son las llaves de todo el negocio.

## 4. Si pasa algo

- **Se filtró un token o una llave secreta**: en Cloudflare bórralo o
  rótalo de inmediato (My Profile → API Tokens, o Turnstile → tu widget →
  *Rotate secret key*).
- **Un cambio rompió algo**: en GitHub revierte el PR (botón *Revert*);
  Cloudflare vuelve a publicar la versión anterior. Si fue una migración,
  se corrige con una migración nueva, nunca editando la vieja.
- **Datos borrados por error**: D1 guarda un historial (*Time Travel*)
  para regresar la base a un momento anterior: Cloudflare → D1 →
  celestya → *Time Travel*. En el plan gratis cubre los últimos días,
  así que actúa rápido.
