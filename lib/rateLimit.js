// Límite de uso básico en memoria (ventana fija por IP).
// OJO: en Vercel cada instancia tiene su propia memoria, así que el límite es
// aproximado. Para algo estricto habría que usar un almacén compartido (KV, Redis).
const buckets = new Map();

export function clientIp(req) {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd && fwd.split(",")[0].trim()) || req.headers.get("x-real-ip") || "local";
}

export function rateLimit(key, limit, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now >= b.reset) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (now >= v.reset) buckets.delete(k);
  }
  return { ok: b.count <= limit, retryAfter: Math.ceil((b.reset - now) / 1000) };
}

export function intFromEnv(name, fallback) {
  const n = parseInt(process.env[name] || "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function tooMany(retryAfter, body) {
  return Response.json(body, { status: 429, headers: { "Retry-After": String(retryAfter) } });
}
