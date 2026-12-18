import {
  getSupabase,
  ensureConversation,
  loadHistory,
  saveMessages,
  loadPreferences,
  upsertPreference,
  deletePreference,
  formatPreferences,
} from "../../../lib/memory";

const BASE_SYSTEM =
  "Eres Jarvis, un asistente personal. Respondes en el idioma en que te escriben (español, francés o inglés). Eres claro, directo y cercano.";

const MEMORY_SYSTEM =
  "\n\nTienes una memoria persistente. Cuando el usuario comparta una preferencia o un dato duradero sobre sí mismo (nombre, idioma preferido, gustos, horarios, personas importantes...), guárdalo con la herramienta remember_preference. Si te pide olvidar algo, usa forget_preference. No guardes datos efímeros ni sensibles (contraseñas, datos bancarios).";

const TOOLS = [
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

async function callClaude(body) {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": process.env.ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({ model: "claude-sonnet-5", max_tokens: 1024, ...body }),
  });
  if (!response.ok) throw new Error("Error de la API: " + (await response.text()));
  return response.json();
}

async function runTool(db, block) {
  const { key, value } = block.input || {};
  if (!key) return "Falta la clave.";
  if (block.name === "remember_preference") {
    await upsertPreference(db, key, String(value ?? ""));
    return `Guardado: ${key}`;
  }
  if (block.name === "forget_preference") {
    await deletePreference(db, key);
    return `Olvidado: ${key}`;
  }
  return "Herramienta desconocida.";
}

export async function POST(req) {
  const { messages = [], conversationId } = await req.json();
  const db = getSupabase();

  // Sin Supabase : comportement d'origine (historique envoyé par le navigateur, pas de mémoire).
  if (!db) {
    try {
      const data = await callClaude({
        system: BASE_SYSTEM,
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
      });
      const reply = data.content?.map((c) => c.text || "").join("") || "";
      return Response.json({ reply });
    } catch (e) {
      return Response.json({ reply: e.message }, { status: 500 });
    }
  }

  try {
    const userText = messages.filter((m) => m.role === "user").at(-1)?.content?.trim();
    if (!userText) return Response.json({ reply: "Mensaje vacío." }, { status: 400 });

    const convId = await ensureConversation(db, conversationId, userText);
    const [history, prefs] = await Promise.all([loadHistory(db, convId), loadPreferences(db)]);

    // L'historique fait foi côté serveur. Claude exige que le 1er message soit "user".
    const apiMessages = history.map((m) => ({ role: m.role, content: m.content }));
    while (apiMessages.length && apiMessages[0].role !== "user") apiMessages.shift();
    apiMessages.push({ role: "user", content: userText });

    const system = BASE_SYSTEM + MEMORY_SYSTEM + formatPreferences(prefs);

    let reply = "";
    for (let i = 0; i < 4; i++) {
      const data = await callClaude({ system, tools: TOOLS, messages: apiMessages });
      reply = data.content?.map((c) => (c.type === "text" ? c.text : "")).join("") || "";
      if (data.stop_reason !== "tool_use") break;

      apiMessages.push({ role: "assistant", content: data.content });
      const results = [];
      for (const block of data.content.filter((c) => c.type === "tool_use")) {
        let out;
        try {
          out = await runTool(db, block);
        } catch (e) {
          out = "Error: " + e.message;
        }
        results.push({ type: "tool_result", tool_use_id: block.id, content: out });
      }
      apiMessages.push({ role: "user", content: results });
    }

    await saveMessages(db, convId, [
      { role: "user", content: userText },
      { role: "assistant", content: reply || "(sin respuesta)" },
    ]);

    return Response.json({ reply, conversationId: convId });
  } catch (e) {
    return Response.json({ reply: "Error: " + e.message }, { status: 500 });
  }
}
