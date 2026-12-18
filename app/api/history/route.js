import { getMemory, loadHistory, listConversations } from "../../../lib/memory";

export const dynamic = "force-dynamic";

// GET /api/history?conversationId=... → messages de la conversation
// GET /api/history                    → liste des conversations récentes
export async function GET(req) {
  const db = getMemory();
  if (!db) return Response.json({ enabled: false, messages: [], conversations: [] });

  const conversationId = new URL(req.url).searchParams.get("conversationId");
  try {
    if (conversationId) {
      const messages = await loadHistory(db, conversationId, 200);
      return Response.json({ enabled: true, messages });
    }
    const data = await listConversations(db, 50);
    return Response.json({ enabled: true, conversations: data });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
