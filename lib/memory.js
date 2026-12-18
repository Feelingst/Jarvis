import { createClient } from "@supabase/supabase-js";
import { createLocalStore } from "./localStore";

// HYPOTHÈSE : un seul utilisateur tant qu'il n'y a pas d'authentification.
export const USER_ID = "default";
// Nombre de messages récents renvoyés à Claude comme contexte.
export const HISTORY_LIMIT = 30;

let client = null;
let localStore = null;

// Choix du stockage de la mémoire :
// - MEMORY_BACKEND=local (par défaut) : fichier JSON dans MEMORY_DIR (D:\Jarvis\memoria par défaut) ;
// - MEMORY_BACKEND=supabase : Supabase (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) ;
// - MEMORY_BACKEND=off : pas de mémoire.
export function getMemory() {
  const backend = (process.env.MEMORY_BACKEND || "local").toLowerCase();
  if (backend === "off") return null;
  if (backend === "supabase") return getSupabase();
  if (!localStore) {
    const dir = process.env.MEMORY_DIR || (process.platform === "win32" ? "D:\\Jarvis\\memoria" : "./data/memoria");
    localStore = createLocalStore(dir);
  }
  return localStore;
}

// Renvoie null si Supabase n'est pas configuré.
export function getSupabase() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  if (!client) {
    client = createClient(url, key, { auth: { persistSession: false } });
  }
  return client;
}

export async function ensureConversation(db, conversationId, firstMessage) {
  if (db.local) return db.ensureConversation(conversationId, firstMessage);
  if (conversationId) {
    const { data } = await db
      .from("conversations")
      .select("id")
      .eq("id", conversationId)
      .eq("user_id", USER_ID)
      .maybeSingle();
    if (data) return data.id;
  }
  const { data, error } = await db
    .from("conversations")
    .insert({ user_id: USER_ID, title: (firstMessage || "").slice(0, 80) || null })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

export async function loadHistory(db, conversationId, limit = HISTORY_LIMIT) {
  if (db.local) return db.loadHistory(conversationId, limit);
  const { data, error } = await db
    .from("messages")
    .select("role, content, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).reverse();
}

export async function saveMessages(db, conversationId, msgs) {
  if (db.local) return db.saveMessages(conversationId, msgs);
  const rows = msgs.map((m) => ({ conversation_id: conversationId, role: m.role, content: m.content }));
  const { error } = await db.from("messages").insert(rows);
  if (error) throw error;
  await db
    .from("conversations")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", conversationId);
}

export async function loadPreferences(db) {
  if (db.local) return db.loadPreferences();
  const { data, error } = await db
    .from("preferences")
    .select("key, value")
    .eq("user_id", USER_ID)
    .order("key");
  if (error) throw error;
  return data || [];
}

export async function upsertPreference(db, key, value) {
  if (db.local) return db.upsertPreference(key, value);
  const { error } = await db
    .from("preferences")
    .upsert(
      { user_id: USER_ID, key, value, updated_at: new Date().toISOString() },
      { onConflict: "user_id,key" }
    );
  if (error) throw error;
}

export async function deletePreference(db, key) {
  if (db.local) return db.deletePreference(key);
  const { error } = await db.from("preferences").delete().eq("user_id", USER_ID).eq("key", key);
  if (error) throw error;
}

export async function listConversations(db, limit = 50) {
  if (db.local) return db.listConversations(limit);
  const { data, error } = await db
    .from("conversations")
    .select("id, title, updated_at")
    .eq("user_id", USER_ID)
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export function formatPreferences(prefs) {
  if (!prefs.length) return "";
  return (
    "\n\nLo que sabes del usuario (perfil persistente, úsalo con naturalidad):\n" +
    prefs.map((p) => `- ${p.key}: ${p.value}`).join("\n")
  );
}
