"use client";
import { useState } from "react";

export default function Login() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!code || loading) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (res.ok) {
        const next = new URLSearchParams(window.location.search).get("next");
        // Solo rutas internas, para no redirigir fuera de la app.
        window.location.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
        return;
      }
      const data = await res.json().catch(() => ({}));
      setError(data.error || "No se pudo entrar.");
    } catch {
      setError("Error de conexión.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      style={{ maxWidth: 320, margin: "0 auto", padding: "25vh 1rem 0", display: "flex", flexDirection: "column", gap: 12 }}
    >
      <p style={{ margin: 0, fontWeight: 500, fontSize: 20, textAlign: "center" }}>Jarvis</p>
      <input
        type="password"
        autoFocus
        autoComplete="current-password"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Código de acceso"
        style={{ padding: "12px 14px", borderRadius: 10, border: "1px solid #333", background: "#1c1c1e", color: "#fff", fontSize: 16 }}
      />
      <button
        type="submit"
        disabled={loading}
        style={{ padding: "12px", borderRadius: 10, border: "none", background: "#3a7bd5", color: "#fff", fontWeight: 500, fontSize: 15 }}
      >
        {loading ? "Comprobando..." : "Entrar"}
      </button>
      {error && <p style={{ margin: 0, color: "#ff6b6b", fontSize: 14, textAlign: "center" }}>{error}</p>}
    </form>
  );
}
