const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
const readServiceKey = () => {
  const old = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (old) return old;
  const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
  return keys.default || Object.values(keys)[0] || '';
};
const SERVICE_KEY = readServiceKey();
const SUBJECT = 'https://miyasho1.github.io/raku-body/';
const LATE_LIMIT_MIN = 40;

const SLOTS = [
  { id: 'breakfast', from: 8 * 60, to: 9 * 60 + 30 },
  { id: 'lunch', from: 12 * 60 + 30, to: 14 * 60 },
  { id: 'dinner', from: 18 * 60 + 30, to: 20 * 60 },
  { id: 'review', from: 21 * 60, to: 22 * 60 }
];

const rest = async (path, options = {}) => {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: SERVICE_KEY,
      ...(SERVICE_KEY.startsWith('eyJ') ? { Authorization: `Bearer ${SERVICE_KEY}` } : {}),
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  if (!res.ok) throw new Error(`rest ${res.status} ${path.split('?')[0]}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
};

const toBase64Url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encodeJson = (value) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));

const loadKeys = async () => {
  const [settings] = await rest('push_settings?id=eq.1&select=cron_secret,public_key,private_jwk');
  return settings;
};

const ensureKeys = async (settings) => {
  if (settings.public_key && settings.private_jwk) return settings;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = toBase64Url(await crypto.subtle.exportKey('raw', pair.publicKey));
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  await rest('push_settings?id=eq.1&public_key=is.null', {
    method: 'PATCH',
    body: JSON.stringify({ public_key: publicKey, private_jwk: privateJwk })
  });
  return loadKeys();
};

const makeAuthorization = async (endpoint, settings) => {
  const key = await crypto.subtle.importKey('jwk', settings.private_jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const body = `${encodeJson({ typ: 'JWT', alg: 'ES256' })}.${encodeJson({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: SUBJECT
  })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body));
  return `vapid t=${body}.${toBase64Url(signature)}, k=${settings.public_key}`;
};

const randomMinute = async (userId, day, slot) => {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${userId}|${day}|${slot.id}`)));
  const ratio = ((hash[0] << 16) | (hash[1] << 8) | hash[2]) / 0x1000000;
  return slot.from + Math.floor(ratio * (slot.to - slot.from));
};

const hasAnswered = (records, day, slot) => {
  const read = (kind) => (records.find((r) => r.kind === kind) || {}).data;
  const list = (kind) => {
    const value = read(kind);
    return Array.isArray(value) ? value : [];
  };
  const isToday = (r) => r && (r.log_date || r.date || String(r.timestamp || '').slice(0, 10)) === day;
  const answers = (read('chat_answers') || {})[day] || {};
  return Boolean(answers[slot.id]) || list('meals').some((m) => isToday(m) && m.meal_slot === slot.id);
};

const claim = async (userId, day, slotId) => {
  const rows = await rest('push_log?on_conflict=user_id,day,slot', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify({ user_id: userId, day, slot: slotId })
  });
  return Array.isArray(rows) && rows.length === 1;
};

const send = async (endpoint, settings) => {
  const res = await fetch(endpoint, {
    method: 'POST',
    redirect: 'manual',
    headers: { Authorization: await makeAuthorization(endpoint, settings), TTL: '1200', Urgency: 'normal' }
  });
  if (res.status === 404 || res.status === 410) {
    await rest(`push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`, { method: 'DELETE' });
  }
  return res.status;
};

const run = async (settings) => {
  const japan = new Date(Date.now() + 9 * 3600 * 1000);
  const day = japan.toISOString().slice(0, 10);
  const minute = japan.getUTCHours() * 60 + japan.getUTCMinutes();
  const slot = SLOTS.find((s) => minute >= s.from && minute < s.to + LATE_LIMIT_MIN);
  if (!slot) return { sent: 0, failed: 0 };

  const subscriptions = await rest('push_subscriptions?select=endpoint,user_id');
  const byUser = new Map();
  subscriptions.forEach((s) => byUser.set(s.user_id, [...(byUser.get(s.user_id) || []), s.endpoint]));

  let sent = 0;
  let failed = 0;
  for (const [userId, endpoints] of byUser) {
    try {
      const at = await randomMinute(userId, day, slot);
      if (minute < at || minute >= at + LATE_LIMIT_MIN) continue;
      const records = await rest(`user_records?user_id=eq.${userId}&kind=in.(meals,chat_answers)&select=kind,data`);
      if (hasAnswered(records, day, slot)) continue;
      if (!(await claim(userId, day, slot.id))) continue;
      for (const endpoint of endpoints) {
        const status = await send(endpoint, settings);
        if (status >= 200 && status < 300) sent += 1;
        else {
          failed += 1;
          console.error('push failed', status, new URL(endpoint).host);
        }
      }
    } catch (error) {
      failed += 1;
      console.error('push error', error instanceof Error ? error.message : 'unknown');
    }
  }
  return { sent, failed };
};

Deno.serve(async (req) => {
  try {
    const settings = await loadKeys();
    if (!settings || req.headers.get('x-cron-secret') !== settings.cron_secret) return new Response('forbidden', { status: 403 });
    const result = await run(await ensureKeys(settings));
    return new Response(JSON.stringify(result), { headers: { 'Content-Type': 'application/json' } });
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'unknown');
    return new Response('error', { status: 500 });
  }
});
