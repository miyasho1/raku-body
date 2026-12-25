import { getServerClient } from './serverSync';

const SETTINGS_CACHE = 'raku-body-settings';
const TONE_URL = '/raku-body/__chat_tone';

export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

export const isAppleMobile = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const isPushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function shareToneWithWorker(tone) {
  try {
    if (!('caches' in window)) return;
    const cache = await caches.open(SETTINGS_CACHE);
    await cache.put(TONE_URL, new Response(tone));
  } catch {
  }
}

const toBytes = (base64Url) => {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64Url.length / 4) * 4, '=');
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
};

const getRegistration = () => Promise.race([
  navigator.serviceWorker.ready,
  new Promise((_, reject) => setTimeout(() => reject(new Error('no worker')), 5000))
]);

const currentSubscription = async () => {
  const registration = await navigator.serviceWorker.getRegistration();
  return registration ? registration.pushManager.getSubscription() : null;
};

export async function getPushStatus(user) {
  if (!user || user.authProvider !== 'server') return 'account';
  if (!isPushSupported()) return isAppleMobile() && !isStandalone() ? 'install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return Notification.permission === 'granted' && (await currentSubscription()) ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

export async function enablePush() {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, reason: permission === 'denied' ? 'denied' : 'dismissed' };
  const sb = getServerClient();
  if (!sb) return { ok: false, reason: 'server' };
  try {
    const { data: publicKey, error } = await sb.rpc('get_push_public_key');
    if (error || !publicKey) return { ok: false, reason: 'server' };
    const registration = await getRegistration();
    const existing = await registration.pushManager.getSubscription();
    if (existing) await existing.unsubscribe();
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) });
    const { error: saveError } = await sb.rpc('save_push_subscription', { p_endpoint: subscription.endpoint });
    if (saveError) {
      await subscription.unsubscribe();
      return { ok: false, reason: 'server' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'server' };
  }
}

export async function disablePush() {
  try {
    if (!isPushSupported()) return;
    const subscription = await currentSubscription();
    if (!subscription) return;
    const { endpoint } = subscription;
    await subscription.unsubscribe();
    const sb = getServerClient();
    if (sb) await sb.rpc('delete_push_subscription', { p_endpoint: endpoint });
  } catch {
  }
}

export async function renewPush() {
  try {
    if (!isPushSupported() || Notification.permission !== 'granted') return;
    const subscription = await currentSubscription();
    const sb = getServerClient();
    if (subscription && sb) await sb.rpc('save_push_subscription', { p_endpoint: subscription.endpoint });
  } catch {
  }
}
