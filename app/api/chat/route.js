import Anthropic from "@anthropic-ai/sdk";

// Recherche web : laisser le temps à la boucle d'outils (Vercel coupe à 10 s par défaut sur Hobby).
export const maxDuration = 60;

const client = new Anthropic(); // lit ANTHROPIC_API_KEY

const MODEL = "claude-sonnet-5";
const MAX_ITERATIONS = 8; // garde-fou contre une boucle d'outils infinie

const SYSTEM =
  "Eres Jarvis, un asistente personal. Respondes en el idioma en que te escriben (español, francés o inglés). " +
  "Eres claro, directo y cercano. Tus respuestas pueden leerse en voz alta, así que evita tablas y listas largas. " +
  "Usa la búsqueda web cuando la pregunta dependa de información reciente o que pueda haber cambiado (noticias, tiempo, precios, horarios, resultados). " +
  "Usa get_current_datetime cuando necesites la fecha o la hora actuales.";

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------

// 1) Recherche web : outil serveur, exécuté par Anthropic (aucune clé en plus).
const webSearchTool = {
  type: "web_search_20260318",
  name: "web_search",
  max_uses: 5,
};

// 2) Date et heure : outil client, exécuté ici.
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

const TOOLS = [webSearchTool, dateTimeTool];

function getCurrentDatetime({ timezone } = {}, defaultTz) {
  const tz = timezone || defaultTz || "Europe/Madrid";
  const now = new Date();
  const formatted = new Intl.DateTimeFormat("es-ES", {
    timeZone: tz,
    dateStyle: "full",
    timeStyle: "long",
  }).format(now);
  return JSON.stringify({ timezone: tz, local: formatted, iso_utc: now.toISOString() });
}

// Outils exécutés côté serveur Next.js (les outils serveur Anthropic n'apparaissent pas ici).
const handlers = {
  get_current_datetime: getCurrentDatetime,
};

// ---------------------------------------------------------------------------
// Route
// ---------------------------------------------------------------------------

export async function POST(req) {
  const { messages = [], timezone } = await req.json();

  // L'API exige que la conversation commence par un message utilisateur :
  // on retire le message d'accueil de Jarvis affiché dans l'interface.
  const firstUser = messages.findIndex((m) => m.role === "user");
  const apiMessages = (firstUser === -1 ? [] : messages.slice(firstUser)).map((m) => ({
    role: m.role,
    content: m.content,
  }));

  if (apiMessages.length === 0) {
    return Response.json({ reply: "" });
  }

  const toolsUsed = [];
  let container; // conteneur du filtrage dynamique de la recherche web

  try {
    for (let i = 0; i < MAX_ITERATIONS; i++) {
      const response = await client.messages.create({
        model: MODEL,
        max_tokens: 16000,
        system: SYSTEM,
        tools: TOOLS,
        messages: apiMessages,
        ...(container ? { container } : {}),
      });

      if (response.container?.id) container = response.container.id;

      for (const block of response.content) {
        if (block.type === "server_tool_use" || block.type === "tool_use") {
          toolsUsed.push(block.name);
        }
      }

      if (response.stop_reason === "refusal") {
        return Response.json({ reply: "Lo siento, no puedo ayudar con eso.", toolsUsed });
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
              content: handler(block.input, timezone),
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
        // Tous les résultats dans un seul message utilisateur.
        apiMessages.push({ role: "user", content: toolResults });
        continue;
      }

      // end_turn, max_tokens, etc. : on renvoie le texte final.
      const reply = response.content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("")
        .trim();
      return Response.json({ reply, toolsUsed });
    }

    return Response.json(
      { reply: "He tardado demasiado buscando. ¿Puedes reformular la pregunta?", toolsUsed },
      { status: 500 }
    );
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return Response.json({ reply: "Error: la clave ANTHROPIC_API_KEY no es válida." }, { status: 500 });
    }
    if (err instanceof Anthropic.RateLimitError) {
      return Response.json({ reply: "Demasiadas peticiones, inténtalo en un momento." }, { status: 429 });
    }
    if (err instanceof Anthropic.APIError) {
      return Response.json({ reply: `Error de la API (${err.status}): ${err.message}` }, { status: 500 });
    }
    return Response.json({ reply: "Error: " + String(err?.message || err) }, { status: 500 });
  }
}
