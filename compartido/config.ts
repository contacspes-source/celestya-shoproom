// Datos públicos de la tienda. Todo lo de aquí puede verse en el navegador:
// nunca pongas contraseñas ni llaves secretas en este archivo.

export const NOMBRE_TIENDA = "Celestya Shoproom";

/** Site key de Cloudflare Turnstile (pública por diseño). La llave secreta nunca va al repo. */
export const TURNSTILE_SITE_KEY = "0x4AAAAAAGkuj0u0Wibraw6B";

/**
 * WhatsApp de la tienda: solo dígitos, con lada de país (52 para México).
 * Vacío = todavía no hay número y el sitio no muestra botones de WhatsApp.
 */
export const WHATSAPP_NUMERO = "";

/** Usuario de Instagram de la tienda (sin @). Se usa para contacto mientras no haya WhatsApp. */
export const INSTAGRAM_USUARIO = "celestyashoproom";
