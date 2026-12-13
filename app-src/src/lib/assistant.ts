import { supabase } from './supabase';

export type AssistantCard = {
  product_id: string; title: string; price: number; was: number | null; image: string | null; in_stock: boolean;
  rating: number; reviews: number; shop_name: string; variant_id: string | null; variant_label: string | null; stock: number | null; suggested_qty: number | null;
};
export type ChatMessage = { id: string; role: 'user' | 'assistant'; content: string; cards?: AssistantCard[] | null; created_at?: string };
export type AskResult = { ok: true; reply: string; cards: AssistantCard[]; remaining: number } | { ok: false; message: string; code?: string };

export async function askAssistant(message: string, productId?: string): Promise<AskResult> {
  const { data, error } = await supabase.functions.invoke('assistant', { body: { message, product_id: productId } });
  if (!error && data?.reply) return { ok: true, reply: data.reply, cards: data.cards ?? [], remaining: Number(data.remaining ?? 0) };
  let body: any = data;
  try { if (error && (error as any).context?.json) body = await (error as any).context.json(); } catch { /* fall through */ }
  return { ok: false, message: body?.error ?? 'The assistant is not available right now. Please try again in a moment.', code: body?.code };
}

export async function loadChat(limit = 60): Promise<ChatMessage[]> {
  const { data } = await supabase.from('assistant_messages').select('id,role,content,cards,created_at').order('created_at', { ascending: false }).limit(limit);
  return ((data as ChatMessage[]) ?? []).reverse();
}

export const clearChat = async (uid: string) => { await supabase.from('assistant_memory').delete().eq('user_id', uid); return supabase.from('assistant_messages').delete().eq('user_id', uid); };

// mode 'on' with hours = pause; 'on' alone = resume; 'off' = no conversation starters at all
export const setAssistantPrefs = (mode: 'on' | 'off', snoozeHours?: number) => supabase.rpc('assistant_set_prefs', { p_mode: mode, p_snooze_hours: snoozeHours ?? null });
