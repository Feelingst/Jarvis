import { getMemory, loadPreferences, upsertPreference, deletePreference } from "../../../lib/memory";

export const dynamic = "force-dynamic";

// Lecture / édition manuelle du profil (en plus de l'outil remember_preference).
export async function GET() {
  const db = getMemory();
  if (!db) return Response.json({ enabled: false, preferences: [] });
  try {
    return Response.json({ enabled: true, preferences: await loadPreferences(db) });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(req) {
  const db = getMemory();
  if (!db) return Response.json({ error: "Memoria desactivada" }, { status: 503 });
  const { key, value } = await req.json();
  if (!key || value == null) return Response.json({ error: "key y value requeridos" }, { status: 400 });
  try {
    await upsertPreference(db, key, String(value));
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}

export async function DELETE(req) {
  const db = getMemory();
  if (!db) return Response.json({ error: "Memoria desactivada" }, { status: 503 });
  const key = new URL(req.url).searchParams.get("key");
  if (!key) return Response.json({ error: "key requerido" }, { status: 400 });
  try {
    await deletePreference(db, key);
    return Response.json({ ok: true });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
