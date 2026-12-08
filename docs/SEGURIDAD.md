# Seguridad · Celestya Shoproom

De qué nos protegemos, cómo, y **qué tienes que configurar tú** fuera del
código (Supabase y Cloudflare). Vuelve a este documento cada vez que
toques cuentas, permisos o la base.

## 1. La idea central: el navegador no es de confianza

Todo lo que corre en el sitio y en el panel lo puede leer y cambiar
cualquiera con la consola del navegador (F12). Por eso ninguna regla
importante vive ahí: viven en la base de datos.

```
 Navegador (sitio / panel)        Supabase
 ┌──────────────────────┐        ┌──────────────────────────────┐
 │ validaciones de UX   │  JWT   │ Auth: contraseñas, correos,  │
 │ (ahorran una llamada,│ ─────► │       CAPTCHA                │
 │  no protegen nada)   │        ├──────────────────────────────┤
 │                      │        │ RLS: qué FILAS ve cada quien │
 │ llave publicable     │        │ GRANT: qué puede hacer cada  │
 │ (es pública, no es   │        │        rol                   │
 │  un secreto)         │        │ CHECK: topes y formatos      │
 └──────────────────────┘        └──────────────────────────────┘
```

1. **Antes de entrar**: Cloudflare Turnstile (CAPTCHA) frena bots en el
   registro y el login.
2. **Al entrar**: Supabase Auth da una sesión. El rol (admin o cliente)
   vive en la base y **ninguna llamada de la API puede cambiarlo**.
3. **Adentro**: RLS decide fila por fila qué ve cada quien. El costo de
   cada producto vive en una tabla que el público no puede leer.

`supabase/pruebas/seguridad.sql` es la evidencia de que esto se cumple.
**Córrelo después de cada migración.**

## 2. Lo que nunca va al repositorio ni a un chat

| Qué | Dónde vive |
| --- | --- |
| Contraseña de la base de datos | Tu gestor de contraseñas |
| Llave secreta de Supabase (`sb_secret_…`) y `service_role` | Solo en el dashboard de Supabase |
| Secret key de Turnstile | Solo en Supabase → Authentication → Attack Protection |
| Tokens de API, datos de tarjeta | En ningún lado del código |

`pruebas/arquitectura.test.ts` falla si alguien sube por error algo con
forma de llave secreta.

Lo que **sí** es público y puede ir en `compartido/config.ts`: la URL del
proyecto de Supabase, la llave publicable (`sb_publishable_…`) y la site
key de Turnstile.

## 3. Configuración obligatoria (checklist)

### 3.1 Turnstile en Supabase

- [x] Widget creado en Cloudflare para `celestya-shoproom.contacspes.workers.dev`
  y `localhost`, modo **Managed**. Site key en `compartido/config.ts`.
- [ ] Supabase → **Authentication → Attack Protection** → *Enable Captcha
  protection* → **Cloudflare Turnstile** → pega la secret key → Save.

Si algún día cambias el widget, cambia **las dos llaves juntas**: con una
site key y un secreto que no son pareja, nadie puede entrar ni
registrarse.

### 3.2 Supabase → Authentication

| Dónde | Qué poner | Por qué |
| --- | --- | --- |
| Sign In / Providers → Email → *Confirm email* | Activado | Sin confirmar, cualquiera registra correos ajenos |
| Sign In / Providers → Email → *Minimum password length* | `8` o más | Contraseñas débiles caen rápido |
| URL Configuration → *Site URL* | `https://celestya-shoproom.contacspes.workers.dev` | A dónde vuelven los enlaces de correo |
| URL Configuration → *Redirect URLs* | la misma dirección y `http://localhost:5174/` | Supabase solo redirige a estas |

Cuando compres dominio propio, cambia la Site URL y las Redirect URLs, y
agrega el dominio al widget de Turnstile.

### 3.3 Storage

- [ ] Bucket `fotos`, **público** (cualquiera ve una foto por su URL).
  La migración 001 limita quién sube: solo el administrador, solo
  jpg/png/webp y máximo 2 MB.

### 3.4 Tu cuenta de administrador

- Contraseña **larga y única** (16+ caracteres, en un gestor de
  contraseñas). Es la llave de todo el negocio.
- Hacerte admin se hará **solo** desde el SQL Editor (los pasos llegan
  con la migración 001); a propósito no habrá forma de hacerlo desde la
  página.

## 4. Si pasa algo

- **Se filtró la llave secreta o `service_role`**: Supabase → Project
  Settings → API Keys → rótala de inmediato.
- **Ves cuentas raras** en Authentication → Users que nunca compraron:
  bórralas y revisa que el CAPTCHA siga activo.
- **Un cambio rompió algo**: en GitHub revierte el PR (botón *Revert*);
  Cloudflare vuelve a publicar la versión anterior. Si fue una migración,
  se corrige con una migración nueva, nunca editando la vieja.
