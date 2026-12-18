import { clientIp, intFromEnv, rateLimit, tooMany } from "../../../lib/rateLimit";

// El acceso ya lo comprueba middleware.js; aquí solo límites de uso.
const MAX_MESSAGES = 40;
const MAX_CHARS_PER_MESSAGE = 4000;
// "claude-sonnet-5" es un identificador válido. Se puede cambiar sin tocar código.
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5";

export async function POST(req) {
  const rl = rateLimit(`chat:${clientIp(req)}`, intFromEnv("CHAT_REQUESTS_PER_MINUTE", 20), 60 * 1000);
  if (!rl.ok) return tooMany(rl.retryAfter, { reply: "Has enviado muchos mensajes seguidos. Espera un momento." });

  let messages;
  try {
    ({ messages } = await req.json());
  } catch {
    return Response.json({ reply: "Petición no válida." }, { status: 400 });
  }
  if (!Array.isArray(messages) || messages.length === 0) {
    return Response.json({ reply: "Petición no válida." }, { status: 400 });
  }

  // Solo los últimos mensajes, solo roles válidos, texto acotado.
  let apiMessages = messages
    .slice(-MAX_MESSAGES)
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS_PER_MESSAGE) }));
  // La API exige que el primer mensaje sea del usuario.
  while (apiMessages.length && apiMessages[0].role !== "user") apiMessages.shift();
  if (apiMessages.length === 0) {
    return Response.json({ reply: "Petición no válida." }, { status: 400 });
  }

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 1024,
      system:
        "Eres Jarvis, un asistente personal. Respondes en el idioma en que te escriben (español, francés o inglés). Eres claro, directo y cercano.",
      messages: apiMessages,
    }),
  });

  if (!response.ok) {
    // El detalle va a los logs del servidor, no al navegador.
    console.error("Anthropic API error", response.status, await response.text());
    return Response.json({ reply: "Jarvis no ha podido responder (error de la API)." }, { status: 502 });
  }

  const data = await response.json();
  const reply = data.content?.map((c) => (c.type === "text" ? c.text : "")).join("") || "";

  return Response.json({ reply });
}
