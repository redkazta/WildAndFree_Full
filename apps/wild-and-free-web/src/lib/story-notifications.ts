// Avisos en vivo de likes en historias.
// - Realtime de Supabase sobre story_likes
// - Notificación in-app (desktop y móvil)
// - Web Notification vía service worker si el usuario dio permiso

import { supabase } from './supabase';
import { showToast } from './toast';
import { playUiSound } from './reaction-sounds';

const STYLE_ID = 'wg-story-notif-style';

let currentUserId: string | null = null;
let channel: any = null;
let ownStoryIds = new Set<string>();
let recentKeys = new Map<string, number>();
let swRegistered = false;

function esc(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
#wg-story-notifs {
  position: fixed; top: calc(68px + env(safe-area-inset-top)); right: 12px; z-index: 10050;
  display: flex; flex-direction: column; gap: 8px; width: min(330px, calc(100vw - 24px));
  pointer-events: none;
}
.wg-story-notif {
  pointer-events: auto; display: flex; align-items: center; gap: 10px;
  padding: 10px; border-radius: 14px;
  background: var(--surface-solid-elev, #111);
  border: 1px solid var(--border, rgba(255,255,255,.14));
  box-shadow: 0 18px 50px rgba(0,0,0,.45);
  color: var(--text, #fff); cursor: pointer;
  animation: wgNotifIn .25s ease both;
}
.wg-story-notif:hover { border-color: var(--primary, #C98300); }
.wg-story-notif-avatar {
  width: 38px; height: 38px; border-radius: 50%; flex-shrink: 0;
  object-fit: cover; background: var(--bg-card, #111);
  display: flex; align-items: center; justify-content: center;
  color: var(--primary, #C98300); font-size: 11px; font-weight: 900;
}
.wg-story-notif-body { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.wg-story-notif-body strong { font-size: 11px; font-weight: 900; color: var(--primary, #C98300); }
.wg-story-notif-body span { font-size: 11px; line-height: 1.35; color: var(--text, #fff); }
.wg-story-notif-close {
  margin-left: auto; flex-shrink: 0; width: 26px; height: 26px; border-radius: 50%;
  border: none; background: transparent; color: var(--text-muted, #888); font-size: 14px;
  cursor: pointer; font-family: inherit;
}
@keyframes wgNotifIn {
  from { opacity: 0; transform: translateY(-8px) scale(.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@media (max-width: 600px) {
  #wg-story-notifs {
    top: auto; bottom: calc(84px + env(safe-area-inset-bottom));
    left: 10px; right: 10px; width: auto;
  }
}
`;
  document.head.appendChild(style);
}

function ensureContainer(): HTMLElement {
  ensureStyles();
  let el = document.getElementById('wg-story-notifs');
  if (!el) {
    el = document.createElement('div');
    el.id = 'wg-story-notifs';
    document.body.appendChild(el);
  }
  return el;
}

async function registerServiceWorker(): Promise<void> {
  if (swRegistered || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('/sw.js');
    swRegistered = true;
  } catch (err) {
    console.warn('[story-notifs] Service worker no registrado:', err);
  }
}

export function storyNotificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function storyNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!storyNotificationsSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestStoryNotificationPermission(): Promise<boolean> {
  if (!storyNotificationsSupported()) {
    showToast('Este navegador no soporta avisos', { type: 'error' });
    return false;
  }
  await registerServiceWorker();
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      showToast('Avisos de likes activados');
      playUiSound('pop');
      return true;
    }
    showToast('No se activaron los avisos', { type: 'error' });
  } catch (err) {
    console.warn('[story-notifs] Permiso:', err);
    showToast('No se pudieron activar los avisos', { type: 'error' });
  }
  return false;
}

async function showNativeNotification(
  title: string,
  body: string,
  url: string,
  icon?: string | null
): Promise<void> {
  if (!storyNotificationsSupported() || Notification.permission !== 'granted') return;
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration && 'showNotification' in registration) {
      await registration.showNotification(title, {
        body,
        icon: icon || '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        data: { url },
        tag: `wg-story-${Date.now()}`,
      } as NotificationOptions);
      return;
    }
    // Fallback desktop (Chrome/Safari/Firefox)
    const notification = new Notification(title, { body, icon: icon || '/icons/icon-192.png', data: { url } } as any);
    notification.onclick = () => {
      window.focus();
      window.location.href = url;
    };
  } catch (err) {
    console.warn('[story-notifs] Notificación nativa:', err);
  }
}

function showInAppLike(profile: any, storyId: string): void {
  const container = ensureContainer();
  const username = profile?.username ? `@${profile.username}` : (profile?.nombre || 'Alguien');
  const url = `/the-wild-times?story=${encodeURIComponent(storyId)}`;

  const card = document.createElement('div');
  card.className = 'wg-story-notif';
  card.setAttribute('role', 'status');
  card.innerHTML = `
    ${profile?.avatar_url
      ? `<img class="wg-story-notif-avatar" src="${esc(profile.avatar_url)}" alt="" />`
      : `<span class="wg-story-notif-avatar">${esc((profile?.nombre || username || '?').slice(0, 2).toUpperCase())}</span>`}
    <span class="wg-story-notif-body">
      <strong>❤️ Nuevo like</strong>
      <span>A ${esc(username)} le gustó tu historia</span>
    </span>
    <button type="button" class="wg-story-notif-close" aria-label="Cerrar">✕</button>`;

  const close = () => card.remove();
  card.querySelector('.wg-story-notif-close')?.addEventListener('click', (event) => {
    event.stopPropagation();
    close();
  });
  card.addEventListener('click', () => {
    close();
    window.location.href = url;
  });

  container.prepend(card);
  while (container.children.length > 3) container.lastElementChild?.remove();
  window.setTimeout(close, 6500);
}

async function refreshOwnStoryIds(): Promise<void> {
  if (!currentUserId) return;
  const { data, error } = await supabase
    .from('stories')
    .select('id')
    .eq('user_id', currentUserId)
    .gt('expires_at', new Date().toISOString());
  if (error) {
    console.warn('[story-notifs] No se pudieron leer tus historias:', error.message);
    return;
  }
  ownStoryIds = new Set((data || []).map((row: any) => row.id));
}

function alreadyNotified(storyId: string, userId: string): boolean {
  const key = `${storyId}:${userId}`;
  const now = Date.now();
  for (const [k, at] of recentKeys) {
    if (now - at > 60000) recentKeys.delete(k);
  }
  if (recentKeys.has(key)) return true;
  recentKeys.set(key, now);
  return false;
}

async function handleLike(payload: any): Promise<void> {
  const storyId = payload?.new?.story_id as string | undefined;
  const likerId = payload?.new?.user_id as string | undefined;
  if (!storyId || !likerId || !currentUserId) return;
  if (likerId === currentUserId) return;

  // Si no es una historia mía, ignoramos sin consultar.
  if (!ownStoryIds.has(storyId)) {
    // Por si publicaste una historia después de inicializar el módulo.
    await refreshOwnStoryIds();
    if (!ownStoryIds.has(storyId)) return;
  }
  if (alreadyNotified(storyId, likerId)) return;

  window.dispatchEvent(new CustomEvent('wg:story-like', { detail: { storyId, userId: likerId } }));

  const { data: profile } = await supabase
    .from('profiles')
    .select('nombre, username, avatar_url')
    .eq('id', likerId)
    .maybeSingle();

  const username = profile?.username ? `@${profile.username}` : (profile?.nombre || 'Alguien');
  showInAppLike(profile, storyId);
  playUiSound('pop');
  void showNativeNotification(
    'Wild Gvng · Nuevo like',
    `A ${username} le gustó tu historia`,
    `/the-wild-times?story=${encodeURIComponent(storyId)}`,
    profile?.avatar_url
  );
}

function handleUnlike(payload: any): void {
  const storyId = payload?.old?.story_id as string | undefined;
  const likerId = payload?.old?.user_id as string | undefined;
  if (!storyId || !likerId) return;
  window.dispatchEvent(new CustomEvent('wg:story-unlike', { detail: { storyId, userId: likerId } }));
}

export async function initStoryNotifications(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const meId = data?.session?.user?.id || null;
  if (!meId) return;
  if (currentUserId === meId && channel) return;

  currentUserId = meId;
  await registerServiceWorker();
  await refreshOwnStoryIds();

  if (channel) {
    try { await supabase.removeChannel(channel); } catch (err) { /* noop */ }
    channel = null;
  }

  try {
    channel = supabase
      .channel(`wg-story-likes-${meId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'story_likes' },
        (payload: any) => { void handleLike(payload); }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'story_likes' },
        (payload: any) => { handleUnlike(payload); }
      )
      .subscribe((status: string) => {
        if (status === 'CHANNEL_ERROR') {
          console.warn('[story-notifs] Realtime no disponible para story_likes');
        }
      });
  } catch (err) {
    console.warn('[story-notifs] No se pudo abrir el canal:', err);
  }

  if (!(window as any).__wgStoryNotifRefresh) {
    (window as any).__wgStoryNotifRefresh = true;
    window.addEventListener('wg:story-created', () => { void refreshOwnStoryIds(); });
  }
}
