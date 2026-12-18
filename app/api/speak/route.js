import { clientIp, intFromEnv, rateLimit, tooMany } from "../../../lib/rateLimit";

// El acceso ya lo comprueba middleware.js; aquí solo límites de uso.
const MAX_TEXT_CHARS = 1500;

export async function POST(req) {
  const rl = rateLimit(`speak:${clientIp(req)}`, intFromEnv("SPEAK_REQUESTS_PER_MINUTE", 20), 60 * 1000);
  if (!rl.ok) return tooMany(rl.retryAfter, { error: "rate_limited" });

  const voiceId = process.env.ELEVENLABS_VOICE_ID;
  if (!process.env.ELEVENLABS_API_KEY || !voiceId) {
    return Response.json({ error: "ElevenLabs no está configurado." }, { status: 503 });
  }

  let text;
  try {
    ({ text } = await req.json());
  } catch {}
  if (typeof text !== "string" || !text.trim()) {
    return Response.json({ error: "Texto vacío." }, { status: 400 });
  }
  text = text.slice(0, MAX_TEXT_CHARS);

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
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
        },
      }),
    }
  );

  if (!response.ok) {
    console.error("ElevenLabs error", response.status, await response.text());
    return Response.json({ error: "Error de síntesis de voz." }, { status: 502 });
  }

  const audioBuffer = await response.arrayBuffer();
  return new Response(audioBuffer, {
    headers: { "Content-Type": "audio/mpeg" },
  });
}
