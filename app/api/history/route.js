import { getSupabase, loadHistory, USER_ID } from "../../../lib/memory";

export const dynamic = "force-dynamic";

// GET /api/history?conversationId=... → messages de la conversation
// GET /api/history                    → liste des conversations récentes
export async function GET(req) {
  const db = getSupabase();
  if (!db) return Response.json({ enabled: false, messages: [], conversations: [] });

  const conversationId = new URL(req.url).searchParams.get("conversationId");
  try {
    if (conversationId) {
      const messages = await loadHistory(db, conversationId, 200);
      return Response.json({ enabled: true, messages });
    }
    const { data, error } = await db
      .from("conversations")
      .select("id, title, updated_at")
      .eq("user_id", USER_ID)
      .order("updated_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return Response.json({ enabled: true, conversations: data });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}
