// Utilidades del código de acceso. Compatibles con Edge (middleware) y Node.
export const SESSION_COOKIE = "jarvis_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 días

// El token de sesión es un hash del código: cambiar ACCESS_CODE invalida
// todas las sesiones abiertas.
export async function sessionTokenFor(code) {
  const data = new TextEncoder().encode(`jarvis-session:v1:${code}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Comparación en tiempo constante (para cadenas de igual longitud).
export function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function isValidSession(cookieValue) {
  const code = process.env.ACCESS_CODE;
  if (!code || !cookieValue) return false;
  return safeEqual(cookieValue, await sessionTokenFor(code));
}
