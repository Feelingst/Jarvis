import Anthropic from "@anthropic-ai/sdk";
import {
  getMemory,
  ensureConversation,
  loadHistory,
  saveMessages,
  loadPreferences,
  upsertPreference,
  deletePreference,
  formatPreferences,
} from "../../../lib/memory";
import { clientIp, intFromEnv, rateLimit, tooMany } from "../../../lib/rateLimit";

// Recherche web : laisser le temps à la boucle d'outils.
export const maxDuration = 60;

const client = new Anthropic(); // lit ANTHROPIC_API_KEY

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5";
const MAX_ITERATIONS = 8; // garde-fou contre une boucle d'outils infinie
const MAX_MESSAGES = 40;
const MAX_CHARS_PER_MESSAGE = 4000;

// Secours local : Llama via Ollama, utilisé si Claude ne répond pas.
const OLLAMA_URL = process.env.OLLAMA_URL || "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.2:3b";
const OLLAMA_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS || 90000);

const BASE_SYSTEM =
  "Eres Jarvis, un asistente personal. Respondes en el idioma en que te escriben (español, francés o inglés). " +
  "Eres claro, directo y cercano. Tus respuestas pueden leerse en voz alta, así que evita tablas y listas largas.";

const TOOLS_SYSTEM =
  " Usa la búsqueda web cuando la pregunta dependa de información reciente o que pueda haber cambiado (noticias, tiempo, precios, horarios, resultados). " +
  "Usa get_current_datetime cuando necesites la fecha o la hora actuales.";

const MEMORY_SYSTEM =
  "\n\nTienes una memoria persistente. Cuando el usuario comparta una preferencia o un dato duradero sobre sí mismo (nombre, idioma preferido, gustos, horarios, personas importantes...), guárdalo con la herramienta remember_preference. Si te pide olvidar algo, usa forget_preference. No guardes datos efímeros ni sensibles (contraseñas, datos bancarios).";

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------

// Recherche web : outil serveur, exécuté par Anthropic (aucune clé en plus).
const webSearchTool = { type: "web_search_20260318", name: "web_search", max_uses: 5 };

const dateTimeTool = {
  name: "get_current_datetime",
  description:
    "Devuelve la fecha y la hora actuales. Úsalo para cualquier pregunta sobre la hora, el día de hoy o cálculos de fechas.",
  input_schema: {
    type: "object",
    properties: {
      timezone: {
        type: "string",
        description:
          "Zona horaria IANA, por ejemplo Europe/Madrid o America/Mexico_City. Por defecto, la del usuario si se conoce.",
      },
    },
    required: [],
    additionalProperties: false,
  },
};

const memoryTools = [
  {
    name: "remember_preference",
    description:
      "Guarda o actualiza un dato duradero del perfil del usuario. Usa claves cortas en snake_case (ej. nombre, idioma_preferido, comida_favorita).",
    input_schema: {
      type: "object",
      properties: {
        key: { type: "string", description: "Clave corta en snake_case" },
        value: { type: "string", description: "Valor a recordar" },
      },
      required: ["key", "value"],
    },
  },
  {
    name: "forget_preference",
    description: "Borra un dato del perfil del usuario por su clave.",
    input_schema: {
      type: "object",
      properties: { key: { type: "string" } },
      required: ["key"],
    },
  },
];

function getCurrentDatetime({ timezone } = {}, ctx) {
  const tz = timezone || ctx.timezone || "Europe/Madrid";
  const now = new Date();
  const formatted = new Intl.DateTimeFormat("es-ES", {
    timeZone: tz,
    dateStyle: "full",
    timeStyle: "long",
  }).format(now);
  return JSON.stringify({ timezone: tz, local: formatted, iso_utc: now.toISOString() });
}

const handlers = {
  get_current_datetime: getCurrentDatetime,
  async remember_preference({ key, value } = {}, ctx) {
    if (!key) throw new Error("Falta la clave.");
    await upsertPreference(ctx.db, key, String(value ?? ""));
    return `Guardado: ${key}`;
  },
  async forget_preference({ key } = {}, ctx) {
    if (!key) throw new Error("Falta la clave.");
    await deletePreference(ctx.db, key);
    return `Olvidado: ${key}`;
  },
};

// ---------------------------------------------------------------------------
// Claude (boucle d'outils) et secours Llama
// ---------------------------------------------------------------------------

async function askClaude({ system, tools, messages, ctx }) {
  const apiMessages = [...messages];
  const toolsUsed = [];
  let container; // conteneur du filtrage dynamique de la recherche web

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system,
      tools,
      messages: apiMessages,
      ...(container ? { container } : {}),
    });

    if (response.container?.id) container = response.container.id;

    for (const block of response.content) {
      if (block.type === "server_tool_use" || block.type === "tool_use") toolsUsed.push(block.name);
    }

    if (response.stop_reason === "refusal") {
      return { reply: "Lo siento, no puedo ayudar con eso.", toolsUsed };
    }

    // La recherche web a atteint sa limite d'itérations côté serveur : on relance tel quel.
    if (response.stop_reason === "pause_turn") {
      apiMessages.push({ role: "assistant", content: response.content });
      continue;
    }

    if (response.stop_reason === "tool_use") {
      apiMessages.push({ role: "assistant", content: response.content });
      const toolResults = [];
      for (const block of response.content) {
        if (block.type !== "tool_use") continue;
        const handler = handlers[block.name];
        try {
          if (!handler) throw new Error(`Herramienta desconocida: ${block.name}`);
          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: await handler(block.input, ctx),
          });
        } catch (err) {
          toolResults.push({
            type: "tool_result",
            tool_use_id: block.id,
            content: String(err?.message || err),
            is_error: true,
          });
        }
      }
      apiMessages.push({ role: "user", content: toolResults });
      continue;
    }

    const reply = response.content
      .filter((b) => b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    return { reply, toolsUsed };
  }

  return { reply: "He tardado demasiado buscando. ¿Puedes reformular la pregunta?", toolsUsed };
}

async function askLlama({ system, messages }) {
  const response = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      stream: false,
      messages: [{ role: "system", content: system }, ...messages],
    }),
    signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Ollama ${response.status}: ${await response.text()}`);
  const data = await response.json();
  return (data.message?.content || "").trim();
}

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

function cleanMessages(messages) {
  const out = messages
    .slice(-MAX_MESSAGES)
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS_PER_MESSAGE) }));
  // La API exige que le premier message soit de l'utilisateur.
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

export async function POST(req) {
  const rl = rateLimit(`chat:${clientIp(req)}`, intFromEnv("CHAT_REQUESTS_PER_MINUTE", 20), 60 * 1000);
  if (!rl.ok) return tooMany(rl.retryAfter, { reply: "Has enviado muchos mensajes seguidos. Espera un momento." });

  let body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ reply: "Petición no válida." }, { status: 400 });
  }
  const { messages, conversationId, timezone } = body || {};
  if (!Array.isArray(messages) || messages.length === 0) {
    return Response.json({ reply: "Petición no válida." }, { status: 400 });
  }

  const db = getMemory();
  const ctx = { db, timezone };

  let apiMessages;
  let system = BASE_SYSTEM + TOOLS_SYSTEM;
  let tools = [webSearchTool, dateTimeTool];
  let convId;
  let userText;

  try {
    if (db) {
      // Avec mémoire (locale ou Supabase) : l'historique fait foi côté serveur, plus le profil de préférences.
      userText = messages.filter((m) => m?.role === "user").at(-1)?.content?.trim()?.slice(0, MAX_CHARS_PER_MESSAGE);
      if (!userText) return Response.json({ reply: "Mensaje vacío." }, { status: 400 });

      convId = await ensureConversation(db, conversationId, userText);
      const [history, prefs] = await Promise.all([loadHistory(db, convId), loadPreferences(db)]);
      apiMessages = cleanMessages([...history, { role: "user", content: userText }]);
      system += MEMORY_SYSTEM + formatPreferences(prefs);
      tools = [...tools, ...memoryTools];
    } else {
      apiMessages = cleanMessages(messages);
    }
  } catch (err) {
    console.error("Memory error", err);
    return Response.json({ reply: "Error de memoria: " + String(err?.message || err) }, { status: 500 });
  }

  if (apiMessages.length === 0) {
    return Response.json({ reply: "Petición no válida." }, { status: 400 });
  }

  let reply;
  let toolsUsed = [];
  let fallback = false;

  try {
    ({ reply, toolsUsed } = await askClaude({ system, tools, messages: apiMessages, ctx }));
  } catch (err) {
    // Le détail va dans les logs du serveur, pas au navigateur.
    console.error("Claude error, trying Llama fallback", err?.status, err?.message);
    try {
      reply = await askLlama({ system: BASE_SYSTEM, messages: apiMessages });
      fallback = true;
    } catch (err2) {
      console.error("Llama fallback error", err2?.message);
      if (err instanceof Anthropic.RateLimitError) {
        return Response.json({ reply: "Demasiadas peticiones, inténtalo en un momento." }, { status: 429 });
      }
      return Response.json({ reply: "Jarvis no ha podido responder (error de la API)." }, { status: 502 });
    }
  }

  if (db && convId) {
    try {
      await saveMessages(db, convId, [
        { role: "user", content: userText },
        { role: "assistant", content: reply || "(sin respuesta)" },
      ]);
    } catch (err) {
      console.error("Save history error", err?.message);
    }
  }

  return Response.json({ reply, toolsUsed, fallback, ...(convId ? { conversationId: convId } : {}) });
}
