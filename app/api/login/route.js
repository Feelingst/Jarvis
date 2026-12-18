import { SESSION_COOKIE, SESSION_MAX_AGE, safeEqual, sessionTokenFor } from "../../../lib/auth";
import { clientIp, intFromEnv, rateLimit, tooMany } from "../../../lib/rateLimit";

export async function POST(req) {
  const expected = process.env.ACCESS_CODE;
  if (!expected) {
    return Response.json({ error: "ACCESS_CODE no está configurado en el servidor." }, { status: 503 });
  }

  // Contra fuerza bruta: pocos intentos por IP cada 15 minutos.
  const rl = rateLimit(`login:${clientIp(req)}`, intFromEnv("LOGIN_ATTEMPTS_PER_15MIN", 10), 15 * 60 * 1000);
  if (!rl.ok) return tooMany(rl.retryAfter, { error: "Demasiados intentos. Prueba más tarde." });

  let code = "";
  try {
    code = String((await req.json())?.code ?? "");
  } catch {}

  // Se comparan hashes para que la comparación sea de longitud fija.
  const [given, wanted] = await Promise.all([sessionTokenFor(code), sessionTokenFor(expected)]);
  if (!safeEqual(given, wanted)) {
    return Response.json({ error: "Código incorrecto." }, { status: 401 });
  }

  const res = Response.json({ ok: true });
  res.headers.append(
    "Set-Cookie",
    `${SESSION_COOKIE}=${wanted}; Path=/; Max-Age=${SESSION_MAX_AGE}; HttpOnly; SameSite=Lax` +
      (process.env.NODE_ENV === "production" ? "; Secure" : "")
  );
  return res;
}
