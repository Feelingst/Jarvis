"use client";
import { useState, useRef, useEffect } from "react";

export default function Home() {
  const GREETING = { role: "assistant", content: "Hola, soy Jarvis. ¿En qué puedo ayudarte?" };
  const [messages, setMessages] = useState([GREETING]);
  const [conversationId, setConversationId] = useState(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [lang, setLang] = useState("es-ES");
  const bottomRef = useRef(null);
  const audioRef = useRef(null);
  const recognitionRef = useRef(null);

  function startListening() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Tu navegador no soporta dictado por voz. Prueba con Chrome o Safari actualizado.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = lang;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognition.onresult = (event) => {
      const transcript = event.results[0][0].transcript;
      setInput((prev) => (prev ? prev + " " + transcript : transcript));
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  function stopListening() {
    recognitionRef.current?.stop();
  }

  async function speak(text) {
    if (!voiceOn || !text) return;
    try {
      setSpeaking(true);
      const res = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) {
        setSpeaking(false);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (audioRef.current) {
        audioRef.current.src = url;
        audioRef.current.play();
      }
    } catch (e) {
      setSpeaking(false);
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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function logout() {
    await fetch("/api/logout", { method: "POST" }).catch(() => {});
    window.location.replace("/login");
  }

  async function sendMessage() {
    const text = input.trim();
    if (!text || loading) return;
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
            {loading ? "Pensando..." : speaking ? "Hablando..." : "Listo"}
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
          onClick={() => setVoiceOn(!voiceOn)}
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
      <audio
        ref={audioRef}
        onEnded={() => setSpeaking(false)}
        onError={() => setSpeaking(false)}
        style={{ display: "none" }}
      />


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
          onClick={sendMessage}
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
