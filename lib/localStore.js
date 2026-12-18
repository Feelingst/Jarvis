// Mémoire locale de Jarvis : un fichier JSON sur le disque (par défaut D:\Jarvis\memoria).
// Pensé pour un seul utilisateur et un seul serveur : les écritures sont sérialisées
// et atomiques (fichier temporaire puis renommage).
import { promises as fs } from "fs";
import path from "path";
import crypto from "crypto";

const MAX_MESSAGES_PER_CONVERSATION = 1000;

export function createLocalStore(dir) {
  const file = path.join(dir, "memoria.json");
  let cache = null;
  let queue = Promise.resolve();

  async function load() {
    if (cache) return cache;
    try {
      cache = JSON.parse(await fs.readFile(file, "utf8"));
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
      cache = { conversations: {}, preferences: {} };
    }
    cache.conversations ||= {};
    cache.preferences ||= {};
    return cache;
  }

  async function persist() {
    await fs.mkdir(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(cache, null, 2), "utf8");
    await fs.rename(tmp, file);
  }

  // Exécute fn sur les données, l'une après l'autre ; write=true enregistre ensuite.
  function run(fn, write = false) {
    const next = queue.then(async () => {
      const data = await load();
      const out = await fn(data);
      if (write) await persist();
      return out;
    });
    queue = next.catch(() => {});
    return next;
  }

  const now = () => new Date().toISOString();

  return {
    local: true,

    ensureConversation(conversationId, firstMessage) {
      return run((d) => {
        if (conversationId && d.conversations[conversationId]) return conversationId;
        const id = crypto.randomUUID();
        d.conversations[id] = {
          id,
          title: (firstMessage || "").slice(0, 80) || null,
          created_at: now(),
          updated_at: now(),
          messages: [],
        };
        return id;
      }, true);
    },

    loadHistory(conversationId, limit) {
      return run((d) => {
        const c = d.conversations[conversationId];
        if (!c) return [];
        return c.messages.slice(-limit).map(({ role, content, created_at }) => ({ role, content, created_at }));
      });
    },

    saveMessages(conversationId, msgs) {
      return run((d) => {
        const c = d.conversations[conversationId];
        if (!c) throw new Error("Conversación no encontrada.");
        for (const m of msgs) c.messages.push({ role: m.role, content: m.content, created_at: now() });
        if (c.messages.length > MAX_MESSAGES_PER_CONVERSATION) {
          c.messages = c.messages.slice(-MAX_MESSAGES_PER_CONVERSATION);
        }
        c.updated_at = now();
      }, true);
    },

    listConversations(limit) {
      return run((d) =>
        Object.values(d.conversations)
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
          .slice(0, limit)
          .map(({ id, title, updated_at }) => ({ id, title, updated_at }))
      );
    },

    loadPreferences() {
      return run((d) =>
        Object.entries(d.preferences)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, p]) => ({ key, value: p.value }))
      );
    },

    upsertPreference(key, value) {
      return run((d) => {
        d.preferences[key] = { value, updated_at: now() };
      }, true);
    },

    deletePreference(key) {
      return run((d) => {
        delete d.preferences[key];
      }, true);
    },
  };
}
