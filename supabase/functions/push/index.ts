// DerinChat anlık bildirim Edge Function'ı (Supabase Database Webhook -> Expo Push API)
// Desteklenen tablolar:
//   (a) ai_messages (INSERT, role = 'assistant') -> sohbetin sahibine (user_id)
//   (b) todos (INSERT / UPDATE, assignee_id atandığında) -> atanan kişiye (assignee_id)
//   (c) channel_messages (INSERT, @kişi etiketi) -> etiketlenen takım üyelerine

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

interface WebhookPayload {
  type: 'INSERT' | 'UPDATE' | 'DELETE';
  table: string;
  schema?: string;
  record: Record<string, unknown> | null;
  old_record?: Record<string, unknown> | null;
}

interface PushMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  data: Record<string, string>;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function clip(text: unknown, max = 140): string {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function normTr(s: string): string {
  return s.trim().toLocaleLowerCase('tr-TR');
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function sbGet<T>(supabaseUrl: string, serviceKey: string, path: string): Promise<T[]> {
  const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`Supabase REST GET ${path} failed (${res.status})`);
  }
  return (await res.json()) as T[];
}

async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const ba = new Uint8Array(ha);
  const bb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < ba.length; i++) {
    diff |= ba[i] ^ bb[i];
  }
  return diff === 0;
}

async function sbDeleteTokens(supabaseUrl: string, serviceKey: string, tokens: string[]): Promise<void> {
  const uniqueTokens = [...new Set(tokens.filter(Boolean))];
  if (!uniqueTokens.length) return;
  const list = uniqueTokens.map(t => `"${t.replace(/"/g, '\\"')}"`).join(',');
  await fetch(`${supabaseUrl}/rest/v1/push_tokens?token=in.(${encodeURIComponent(list)})`, {
    method: 'DELETE',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
    },
  });
}

async function fetchTokensForUsers(supabaseUrl: string, serviceKey: string, userIds: string[]): Promise<string[]> {
  const unique = [...new Set(userIds.filter(Boolean))];
  if (!unique.length) return [];
  const allowedUsers = new Set(unique);
  const rows = await sbGet<{ user_id: string; token: string }>(
    supabaseUrl,
    serviceKey,
    `push_tokens?select=user_id,token&user_id=in.(${unique.map(encodeURIComponent).join(',')})`,
  );
  return [
    ...new Set(
      rows
        .filter(r => allowedUsers.has(r.user_id))
        .map(r => r.token)
        .filter(t => t.startsWith('ExponentPushToken[') || t.startsWith('ExpoPushToken[')),
    ),
  ];
}

function findMentionedUserIds(
  content: string,
  members: Array<{ id: string; display_name: string }>,
  senderId: string | null,
): string[] {
  if (!content.includes('@')) return [];
  const lowerContent = normTr(content);
  const hits: string[] = [];

  for (const m of members) {
    if (senderId && m.id === senderId) continue;
    const full = normTr(m.display_name);
    if (!full) continue;
    const first = full.split(/\s+/)[0] ?? '';
    const candidates = first && first !== full ? [full, first] : [full];

    const matched = candidates.some(name => {
      if (name === 'derinai' || name.length < 2) return false;
      const re = new RegExp(`(^|[^\\p{L}\\p{N}_])@${escapeRegExp(name)}(?=$|[^\\p{L}\\p{N}_])`, 'u');
      return re.test(lowerContent);
    });
    if (matched) hits.push(m.id);
  }
  return hits;
}

async function sendExpoPush(
  supabaseUrl: string,
  serviceKey: string,
  messages: PushMessage[],
): Promise<{ sent: number; removed: number }> {
  if (!messages.length) return { sent: 0, removed: 0 };

  const deadTokens: string[] = [];
  let sent = 0;

  for (let i = 0; i < messages.length; i += 100) {
    const batch = messages.slice(i, i + 100);
    const res = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        'accept-encoding': 'gzip, deflate',
      },
      body: JSON.stringify(batch),
    });

    if (!res.ok) {
      throw new Error(`Expo Push API failed (${res.status})`);
    }
    const payload = (await res.json()) as { data?: Array<{ status?: string; details?: { error?: string } }> };
    const tickets = payload.data ?? [];
    tickets.forEach((ticket, idx) => {
      if (ticket.status === 'ok') {
        sent += 1;
      } else if (ticket.details?.error === 'DeviceNotRegistered') {
        const tok = batch[idx]?.to;
        if (tok) deadTokens.push(tok);
      }
    });
  }

  if (deadTokens.length) {
    await sbDeleteTokens(supabaseUrl, serviceKey, deadTokens);
  }
  return { sent, removed: deadTokens.length };
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const webhookSecret = Deno.env.get('PUSH_WEBHOOK_SECRET');
  if (!webhookSecret) {
    return json({ error: 'Missing PUSH_WEBHOOK_SECRET environment variable' }, 500);
  }
  const got = req.headers.get('x-webhook-secret');
  if (!got || !(await constantTimeEqual(got, webhookSecret))) {
    return json({ error: 'Unauthorized' }, 401);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return json({ error: 'Missing Supabase environment variables' }, 500);
  }

  let payload: WebhookPayload;
  try {
    payload = (await req.json()) as WebhookPayload;
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }

  const { type, table, record, old_record } = payload;
  if (!record) return json({ skipped: true, reason: 'no_record' });

  try {
    let recipients: string[] = [];
    let title = 'DerinChat';
    let body = '';
    let data: Record<string, string> = {};

    // (a) DerinAI cevabı -> sohbetin sahibine
    if (table === 'ai_messages' && type === 'INSERT') {
      if (record.role !== 'assistant') {
        return json({ skipped: true, reason: 'not_assistant_reply' });
      }
      const userId = String(record.user_id ?? '');
      const convId = String(record.conversation_id ?? '');
      if (!userId || !convId) return json({ skipped: true, reason: 'missing_ids' });

      const convs = await sbGet<{ title: string }>(
        supabaseUrl,
        serviceKey,
        `conversations?select=title&id=eq.${encodeURIComponent(convId)}&limit=1`,
      );
      recipients = [userId];
      title = convs[0]?.title ? `DerinAI · ${clip(convs[0].title, 48)}` : 'DerinAI';
      body = clip(record.content, 140) || 'Yeni yanıtın hazır.';
      data = {
        type: 'ai_message',
        conversation_id: convId,
        url: `derinchat://sohbet/${convId}`,
      };
    }
    // (b) Todo bir kişiye atanınca -> atanan kişiye
    else if (table === 'todos' && (type === 'INSERT' || type === 'UPDATE')) {
      const assigneeId = record.assignee_id ? String(record.assignee_id) : '';
      const prevAssigneeId = old_record?.assignee_id ? String(old_record.assignee_id) : '';
      if (!assigneeId || record.done === true) {
        return json({ skipped: true, reason: 'no_assignee_or_done' });
      }
      if (type === 'UPDATE' && assigneeId === prevAssigneeId) {
        return json({ skipped: true, reason: 'assignee_unchanged' });
      }
      const todoId = String(record.id ?? '');
      recipients = [assigneeId];
      title = 'Sana yeni bir todo atandı';
      const due = record.due_date ? ` (${String(record.due_date)})` : '';
      body = clip(`${String(record.text ?? '')}${due}`, 140);
      data = {
        type: 'todo_assigned',
        todo_id: todoId,
        url: `derinchat://todo?id=${todoId}`,
      };
    }
    // (c) Takım mesajında @kişi etiketlenince -> etiketlenen kişiye
    else if (table === 'channel_messages' && type === 'INSERT') {
      const content = String(record.content ?? '');
      const teamId = String(record.team_id ?? '');
      const channelId = String(record.channel_id ?? '');
      const senderId = record.user_id ? String(record.user_id) : null;
      if (!content.includes('@') || !teamId || !channelId) {
        return json({ skipped: true, reason: 'no_mention' });
      }

      const [memberRows, channels] = await Promise.all([
        sbGet<{ user_id: string; role: string }>(
          supabaseUrl,
          serviceKey,
          `team_members?select=user_id,role&team_id=eq.${encodeURIComponent(teamId)}`,
        ),
        sbGet<{ name: string; unit_id: string | null }>(
          supabaseUrl,
          serviceKey,
          `channels?select=name,unit_id&id=eq.${encodeURIComponent(channelId)}&limit=1`,
        ),
      ]);
      const channelRow = channels[0];
      if (!channelRow) return json({ skipped: true, reason: 'channel_not_found' });

      let memberIds = memberRows.map(m => m.user_id);
      if (channelRow.unit_id) {
        const unitRows = await sbGet<{ user_id: string }>(
          supabaseUrl,
          serviceKey,
          `unit_members?select=user_id&unit_id=eq.${encodeURIComponent(channelRow.unit_id)}`,
        );
        const unitSet = new Set(unitRows.map(u => u.user_id));
        memberIds = memberRows
          .filter(m => m.role === 'captain' || unitSet.has(m.user_id))
          .map(m => m.user_id);
      }
      if (!memberIds.length) return json({ skipped: true, reason: 'no_members' });

      const profiles = await sbGet<{ id: string; display_name: string }>(
        supabaseUrl,
        serviceKey,
        `profiles?select=id,display_name&id=in.(${memberIds.join(',')})`,
      );

      recipients = findMentionedUserIds(content, profiles, senderId);
      if (!recipients.length) return json({ skipped: true, reason: 'no_matching_member' });

      const senderName = senderId
        ? (profiles.find(p => p.id === senderId)?.display_name || 'Takım arkadaşın')
        : 'DerinAI';
      const chName = channels[0]?.name ? `#${channels[0].name}` : 'Takım';

      title = `${chName} · ${senderName}`;
      body = clip(content, 140);
      data = {
        type: 'channel_mention',
        channel_id: channelId,
        message_id: String(record.id ?? ''),
        url: `derinchat://takim?channel=${channelId}`,
      };
    } else {
      return json({ skipped: true, reason: 'unsupported_event' });
    }

    const tokens = await fetchTokensForUsers(supabaseUrl, serviceKey, recipients);
    if (!tokens.length) {
      return json({ ok: true, sent: 0, reason: 'no_tokens' });
    }

    const messages: PushMessage[] = tokens.map(to => ({
      to,
      title,
      body,
      sound: 'default',
      data,
    }));

    const result = await sendExpoPush(supabaseUrl, serviceKey, messages);
    return json({ ok: true, ...result });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Internal error' }, 500);
  }
});
