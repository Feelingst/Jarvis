// Voz de Jarvis.
// Por defecto usa VoiceStudio en local (API compatible OpenAI, puerto 3900).
// Si TTS_PROVIDER=elevenlabs (o VoiceStudio no responde y hay clave de ElevenLabs),
// usa ElevenLabs como alternativa.
import { clientIp, intFromEnv, rateLimit, tooMany } from "../../../lib/rateLimit";

// El acceso ya lo comprueba middleware.js; aquí solo límites de uso.
const MAX_TEXT_CHARS = 1500;

const VOICESTUDIO_URL = process.env.VOICESTUDIO_URL || "http://localhost:3900";
const VOICESTUDIO_VOICE = process.env.VOICESTUDIO_VOICE || "default";
const VOICESTUDIO_TIMEOUT_MS = Number(process.env.VOICESTUDIO_TIMEOUT_MS || 120000);

async function voiceStudio(text) {
  const response = await fetch(`${VOICESTUDIO_URL}/v1/audio/speech`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "tts-1",
      voice: VOICESTUDIO_VOICE,
      input: text,
      response_format: "wav",
    }),
    signal: AbortSignal.timeout(VOICESTUDIO_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`VoiceStudio ${response.status}: ${await response.text()}`);
  }
  return {
    audio: await response.arrayBuffer(),
    type: response.headers.get("content-type") || "audio/wav",
  };
}

async function elevenLabs(text) {
  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  const response = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "xi-api-key": process.env.ELEVENLABS_API_KEY,
      },
      body: JSON.stringify({
        text,
        model_id: "eleven_multilingual_v2",
        voice_settings: { stability: 0.5, similarity_boost: 0.75 },
      }),
    }
  );
  if (!response.ok) {
    throw new Error(`ElevenLabs ${response.status}: ${await response.text()}`);
  }
  return { audio: await response.arrayBuffer(), type: "audio/mpeg" };
}

export async function POST(req) {
  const rl = rateLimit(`speak:${clientIp(req)}`, intFromEnv("SPEAK_REQUESTS_PER_MINUTE", 20), 60 * 1000);
  if (!rl.ok) return tooMany(rl.retryAfter, { error: "rate_limited" });

  let text;
  try {
    ({ text } = await req.json());
  } catch {}
  if (typeof text !== "string" || !text.trim()) {
    return Response.json({ error: "Texto vacío." }, { status: 400 });
  }
  text = text.slice(0, MAX_TEXT_CHARS);

  const provider = (process.env.TTS_PROVIDER || "voicestudio").toLowerCase();
  const hasEleven = !!(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID);
  const order =
    provider === "elevenlabs"
      ? hasEleven ? [elevenLabs] : []
      : hasEleven
      ? [voiceStudio, elevenLabs]
      : [voiceStudio];

  if (order.length === 0) {
    return Response.json({ error: "ElevenLabs no está configurado." }, { status: 503 });
  }

  for (const engine of order) {
    try {
      const { audio, type } = await engine(text);
      return new Response(audio, { headers: { "Content-Type": type } });
    } catch (e) {
      // El detalle va a los logs del servidor, no al navegador.
      console.error("[speak]", String(e?.message || e));
    }
  }
  return Response.json({ error: "Error de síntesis de voz." }, { status: 502 });
}
