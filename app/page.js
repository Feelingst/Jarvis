"use client";
import { useState, useRef, useEffect } from "react";

// Voz de Jarvis: "browser" (voz integrada del dispositivo, instantánea y gratuita, por defecto)
// o "server" (VoiceStudio/ElevenLabs vía /api/speak).
const VOICE_MODE = process.env.NEXT_PUBLIC_VOICE_MODE || "browser";

// Idioma aproximado de la respuesta, para elegir la voz correcta.
function guessLang(text, fallback) {
  const t = " " + text.toLowerCase() + " ";
  const score = (words) => words.reduce((n, w) => n + (t.split(w).length - 1), 0);
  const scores = {
    "es-ES": score([" el ", " la ", " que ", " de ", " y ", " es ", " en ", " por ", " para ", "ñ", "¿", "¡", " está "]),
    "fr-FR": score([" le ", " la ", " les ", " des ", " est ", " et ", " je ", " vous ", " pour ", " une ", " c'est ", "ç", "è"]),
    "en-US": score([" the ", " and ", " is ", " you ", " to ", " of ", " it ", " for ", " are ", " with "]),
  };
  const best = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : fallback;
}

function pickVoice(lang) {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const prefix = lang.slice(0, 2);
  const matching = voices.filter((v) => v.lang?.toLowerCase().startsWith(prefix));
  const exact = matching.filter((v) => v.lang?.toLowerCase().replace("_", "-") === lang.toLowerCase());
  const pool = exact.length ? exact : matching;
  return (
    pool.find((v) => /premium|enhanced|mejorad|améliorée|siri/i.test(v.name)) ||
    pool.find((v) => v.localService) ||
    pool[0] ||
    null
  );
}

export default function Home() {
  const GREETING = { role: "assistant", content: "Hola, soy Jarvis. ¿En qué puedo ayudarte?" };
  const [messages, setMessages] = useState([GREETING]);
  const [conversationId, setConversationId] = useState(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [micError, setMicError] = useState("");
  const [lang, setLang] = useState("es-ES");
  const bottomRef = useRef(null);
  const audioRef = useRef(null);
  const speakRunRef = useRef(0);
  const recognitionRef = useRef(null);
  const sendRef = useRef(null);

  function startListening() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Tu navegador no soporta dictado por voz. Prueba con Chrome o Safari actualizado.");
      return;
    }
    // En iPhone, el micro no arranca mientras la voz de Jarvis ocupa el audio
    // o si queda un dictado anterior abierto: se corta todo y se espera un momento.
    if (voiceOn) unlockBrowserVoice(); // el toque en 🎤 sirve de gesto para la voz de la respuesta
    stopSpeaking();
    try {
      recognitionRef.current?.abort();
    } catch {}
    recognitionRef.current = null;
    setMicError("");
    setListening(true);

    setTimeout(() => {
      const recognition = new SpeechRecognition();
      recognition.lang = lang;
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      // Garde-fou : si Safari ne signale jamais la fin, on libère le micro.
      const guard = setTimeout(() => {
        try {
          recognition.abort();
        } catch {}
        setListening(false);
      }, 20000);

      recognition.onend = () => {
        clearTimeout(guard);
        if (recognitionRef.current === recognition) recognitionRef.current = null;
        setListening(false);
      };
      recognition.onerror = (e) => {
        clearTimeout(guard);
        setListening(false);
        if (e.error && e.error !== "aborted" && e.error !== "no-speech") setMicError(e.error);
      };
      recognition.onresult = (event) => {
        const transcript = event.results[0][0].transcript.trim();
        if (!transcript) return;
        // Se muestra el texto dictado y se envía solo un instante después.
        setInput((prev) => {
          const full = prev.trim() ? prev.trim() + " " + transcript : transcript;
          setTimeout(() => sendRef.current?.(full), 600);
          return full;
        });
      };

      recognitionRef.current = recognition;
      try {
        recognition.start();
      } catch (e) {
        clearTimeout(guard);
        setListening(false);
        setMicError(String(e?.message || e));
      }
    }, 300);
  }

  function stopListening() {
    try {
      recognitionRef.current?.stop();
    } catch {}
    setListening(false);
  }

  // Trocea la respuesta en frases para empezar a hablar antes
  // (la voz local en CPU es lenta con textos largos).
  function splitSentences(text) {
    const clean = text
      .replace(/[*_`#>]+/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const parts = clean.match(/[^.!?¡¿\n]+[.!?]*\s*/g) || [clean];
    const out = [];
    let buf = "";
    for (const p of parts) {
      buf += p;
      if (buf.length >= 40) {
        out.push(buf.trim());
        buf = "";
      }
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }

  async function fetchAudio(text) {
    try {
      const res = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) return null;
      return URL.createObjectURL(await res.blob());
    } catch (e) {
      return null;
    }
  }

  function playUrl(url) {
    return new Promise((resolve) => {
      const audio = audioRef.current;
      if (!audio) return resolve();
      const done = () => {
        audio.onended = null;
        audio.onerror = null;
        URL.revokeObjectURL(url);
        resolve();
      };
      audio.onended = done;
      audio.onerror = done;
      audio.src = url;
      audio.play().catch(done);
    });
  }

  function stopSpeaking() {
    speakRunRef.current++;
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.dispatchEvent(new Event("ended"));
    }
    setSpeaking(false);
  }

  // Desbloquea la voz del navegador (iOS exige un gesto del usuario antes de hablar).
  function unlockBrowserVoice() {
    if (VOICE_MODE !== "browser" || !window.speechSynthesis) return;
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  }

  function speakBrowser(text, runId) {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const parts = splitSentences(text);
    if (!parts.length) return;
    const replyLang = guessLang(text, lang);
    const voice = pickVoice(replyLang);
    setSpeaking(true);
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part);
      u.lang = voice?.lang || replyLang;
      if (voice) u.voice = voice;
      u.rate = 1.05;
      if (i === parts.length - 1) {
        u.onend = u.onerror = () => {
          if (speakRunRef.current === runId) setSpeaking(false);
        };
      }
      synth.speak(u);
    });
  }

  async function speak(text) {
    if (!voiceOn || !text) return;
    const runId = ++speakRunRef.current;
    if (VOICE_MODE === "browser") return speakBrowser(text, runId);
    const parts = splitSentences(text);
    if (!parts.length) return;
    setSpeaking(true);
    try {
      let next = fetchAudio(parts[0]);
      for (let i = 0; i < parts.length; i++) {
        const current = next;
        // Genera la frase siguiente mientras suena la actual
        if (i + 1 < parts.length) next = fetchAudio(parts[i + 1]);
        const url = await current;
        if (speakRunRef.current !== runId) return;
        if (url) await playUrl(url);
        if (speakRunRef.current !== runId) return;
      }
    } finally {
      if (speakRunRef.current === runId) setSpeaking(false);
    }
  }

  // Recharge la dernière conversation mémorisée (si Supabase est configuré).
  useEffect(() => {
    const saved = localStorage.getItem("jarvis_conversation_id");
    if (!saved) return;
    setConversationId(saved);
    fetch(`/api/history?conversationId=${encodeURIComponent(saved)}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.enabled && data.messages?.length) {
          setMessages([GREETING, ...data.messages.map((m) => ({ role: m.role, content: m.content }))]);
        }
      })
      .catch(() => {});
  }, []);

  function newConversation() {
    localStorage.removeItem("jarvis_conversation_id");
    setConversationId(null);
    setMessages([GREETING]);
  }

  // Las voces del navegador se cargan de forma asíncrona.
  useEffect(() => {
    window.speechSynthesis?.getVoices();
    if (window.speechSynthesis) window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function logout() {
    await fetch("/api/logout", { method: "POST" }).catch(() => {});
    window.location.replace("/login");
  }

  async function sendMessage(override) {
    const text = (typeof override === "string" ? override : input).trim();
    if (!text || loading) return;
    stopSpeaking();
    if (voiceOn) unlockBrowserVoice();
    const newMessages = [...messages, { role: "user", content: text }];
    setMessages(newMessages);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: newMessages,
          conversationId,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        }),
      });
      if (res.status === 401) {
        window.location.replace("/login");
        return;
      }
      const data = await res.json();
      const reply = data.reply || "(sin respuesta)";
      if (data.conversationId) {
        setConversationId(data.conversationId);
        localStorage.setItem("jarvis_conversation_id", data.conversationId);
      }
      setMessages([...newMessages, { role: "assistant", content: reply }]);
      if (res.ok) speak(reply);
    } catch (e) {
      setMessages([...newMessages, { role: "assistant", content: "Error al conectar con Jarvis." }]);
    } finally {
      setLoading(false);
    }
  }

  sendRef.current = sendMessage;

  return (
    <div style={{ maxWidth: 480, margin: "0 auto", padding: "1.5rem 1rem", minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: "1.5rem" }}>
        <div style={{
          width: 40, height: 40, borderRadius: "50%",
          border: "1px solid #3a7bd5", display: "flex", alignItems: "center",
          justifyContent: "center", background: "rgba(58,123,213,0.15)"
        }}>
          🎙️
        </div>
        <div style={{ flex: 1 }}>
          <p style={{ margin: 0, fontWeight: 500 }}>Jarvis</p>
          <p style={{ margin: 0, fontSize: 12, color: "#8a8a8a" }}>
            {loading ? "Pensando..." : listening ? "Escuchando..." : speaking ? "Hablando..." : micError ? `Micro: ${micError}` : "Listo"}
          </p>
        </div>
        <div style={{ display: "flex", gap: 4, marginRight: 4 }}>
          {[
            { code: "es-ES", label: "ES" },
            { code: "fr-FR", label: "FR" },
            { code: "en-US", label: "EN" },
          ].map((l) => (
            <button
              key={l.code}
              onClick={() => setLang(l.code)}
              style={{
                fontSize: 11, padding: "4px 8px", borderRadius: 8,
                border: lang === l.code ? "1px solid #3a7bd5" : "1px solid #333",
                background: lang === l.code ? "rgba(58,123,213,0.2)" : "transparent",
                color: "#fff",
              }}
            >
              {l.label}
            </button>
          ))}
        </div>
        <button
          onClick={newConversation}
          style={{
            width: 36, height: 36, borderRadius: "50%", border: "1px solid #333",
            background: "#1c1c1e", color: "#fff", fontSize: 16, marginRight: 4,
          }}
          aria-label="Nueva conversación"
          title="Nueva conversación"
        >
          ＋
        </button>
        <button
          onClick={() => {
            if (speaking) stopSpeaking();
            setVoiceOn(!voiceOn);
          }}
          style={{
            width: 36, height: 36, borderRadius: "50%", border: "1px solid #333",
            background: voiceOn ? "#3a7bd5" : "#1c1c1e", color: "#fff", fontSize: 16,
          }}
          aria-label={voiceOn ? "Desactivar voz" : "Activar voz"}
        >
          {voiceOn ? "🔊" : "🔇"}
        </button>
        <button
          onClick={logout}
          style={{
            width: 36, height: 36, borderRadius: "50%", border: "1px solid #333",
            background: "#1c1c1e", color: "#fff", fontSize: 16,
          }}
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
        >
          🔒
        </button>
      </div>
      <audio ref={audioRef} style={{ display: "none" }} />


      <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
        {messages.map((m, i) => (
          <div key={i} style={{
            alignSelf: m.role === "user" ? "flex-end" : "flex-start",
            background: m.role === "user" ? "#3a7bd5" : "#1c1c1e",
            color: "#fff",
            padding: "10px 14px",
            borderRadius: 14,
            maxWidth: "80%",
            fontSize: 15,
            lineHeight: 1.5,
          }}>
            {m.content}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div style={{ display: "flex", gap: 8, marginTop: "1rem" }}>
        <button
          onClick={listening ? stopListening : startListening}
          style={{
            width: 44, height: 44, borderRadius: 10, border: "none", flexShrink: 0,
            background: listening ? "#d64545" : "#1c1c1e",
            color: "#fff", fontSize: 18,
          }}
          aria-label={listening ? "Detener dictado" : "Hablar a Jarvis"}
        >
          {listening ? "⏹️" : "🎤"}
        </button>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && sendMessage()}
          placeholder="Escribe a Jarvis..."
          style={{
            flex: 1, padding: "12px 14px", borderRadius: 10,
            border: "1px solid #333", background: "#1c1c1e", color: "#fff", fontSize: 15,
          }}
        />
        <button
          onClick={() => sendMessage()}
          disabled={loading}
          style={{
            padding: "0 18px", borderRadius: 10, border: "none",
            background: "#3a7bd5", color: "#fff", fontWeight: 500,
          }}
        >
          Enviar
        </button>
      </div>
    </div>
  );
}
