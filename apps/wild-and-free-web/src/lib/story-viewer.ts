// Visor de historias tipo Instagram: 15s por historia, tap/flechas,
// vistas, likes, respuestas y compartir (mensaje, link o publicación).

import { supabase } from './supabase';
import { showToast } from './toast';
import { playUiSound } from './reaction-sounds';
import {
  requestStoryNotificationPermission,
  storyNotificationPermission,
  storyNotificationsSupported,
} from './story-notifications';
import { markStorySeenLocal } from './story-seen';
import { closeStarMarkup, ensureCloseStarStyles, getCloseFriendOwnerIds, ownsCloseStar } from './close-friends';

export type StoryItem = {
  id: string;
  user_id: string;
  media_url: string | null;
  text_content?: string | null;
  background?: string | null;
  caption?: string | null;
  created_at: string;
  expires_at?: string | null;
  close_friends_only?: boolean | null;
};

export type StoryUser = {
  id: string;
  username: string | null;
  nombre: string | null;
  avatar_url: string | null;
};

export type StoryGroup = {
  user: StoryUser;
  stories: StoryItem[];
  isOwn?: boolean;
  hasUnseen?: boolean;
  closeOnly?: boolean;
  startIndex?: number;
};

type ViewerOptions = {
  startIndex?: number;
  onClose?: () => void;
  archive?: boolean;
};

type Refs = Record<string, any>;

const STYLE_ID = 'wg-story-viewer-style';
const STORY_MS = 15000;

let root: HTMLElement | null = null;
let refs: Refs | null = null;
let group: StoryGroup | null = null;
let index = 0;
let meId: string | null = null;
let timer: number | undefined;
let renderToken = 0;
let liked = false;
let likeCount = 0;
let paused = false;
let onCloseCb: (() => void) | null = null;
let previousBodyOverflow = '';
let lastSwipeAt = 0;
let viewersTick: number | undefined;
let likeChannel: any = null;
let likeChannelStoryId: string | null = null;
const viewersCache = new Map<string, { at: number; viewers: any[] }>();
const mediaAspectCache = new Map<string, number>();
let currentMediaAspect = 9 / 16;
let closeOwners = new Set<string>();

function esc(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function timeAgo(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return 'hace un momento';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `hace ${days} d`;
}

function storyLink(story: StoryItem): string {
  return `${window.location.origin}/the-wild-times?story=${encodeURIComponent(story.id)}`;
}

function currentStory(): StoryItem | null {
  return group?.stories[index] || null;
}

function ensureStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.sv-root { position: fixed; inset: 0; z-index: 10000; display: flex; align-items: center; justify-content: center; background: radial-gradient(ellipse at 50% 24%, rgba(30, 22, 8, .9), rgba(0, 0, 0, .97) 72%); backdrop-filter: blur(6px); }
.sv-root[hidden], .sv-sheet[hidden], .sv-share-menu[hidden] { display: none !important; }
.sv-stage {
  position: relative; width: min(430px, 100vw); height: min(100dvh, 900px);
  background: #050505; overflow: hidden; border-radius: 16px; touch-action: pan-y;
  box-shadow: 0 26px 80px rgba(0, 0, 0, .7), 0 0 0 1px rgba(255, 255, 255, .06);
}
.sv-media { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; }
.sv-media img { width: 100%; height: 100%; object-fit: cover; display: block; }
.sv-text {
  width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
  padding: 28px; text-align: center; font-size: clamp(1.4rem, 6vw, 2rem);
  font-weight: 800; line-height: 1.35; color: #fff; white-space: pre-wrap; overflow-wrap: anywhere;
}
.sv-progress { position: absolute; top: calc(8px + env(safe-area-inset-top)); left: 10px; right: 10px; display: flex; gap: 4px; z-index: 7; }
.sv-progress span { flex: 1; height: 3px; border-radius: 999px; background: rgba(255,255,255,.22); overflow: hidden; }
.sv-progress span::after { content: ''; display: block; height: 100%; width: 0; background: linear-gradient(90deg, #FFD166, #fff); box-shadow: 0 0 8px rgba(255,255,255,.55); }
.sv-progress span.sv-done::after { width: 100%; }
.sv-progress span.sv-run::after { animation: svBar 15s linear forwards; }
.sv-progress span.sv-paused::after { animation-play-state: paused; }
@keyframes svBar { to { width: 100%; } }
.sv-top {
  position: absolute; top: 0; left: 0; right: 0; z-index: 8;
  display: flex; align-items: center; gap: 9px;
  padding: calc(22px + env(safe-area-inset-top)) 12px 16px;
  background: linear-gradient(to bottom, rgba(0,0,0,.82), rgba(0,0,0,.3) 62%, transparent);
}
.sv-avatar {
  width: 34px; height: 34px; border-radius: 50%; flex-shrink: 0;
  background: var(--bg-card, #111) center/cover no-repeat;
  border: 2px solid rgba(255,255,255,.9);
  box-shadow: 0 0 0 3px rgba(201, 131, 0, .22);
  display: flex; align-items: center; justify-content: center;
  color: var(--primary, #C98300); font-size: 10px; font-weight: 900;
}
.sv-user { min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.sv-user strong, .sv-user a { color: #fff; font-size: 12px; font-weight: 900; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-decoration: none; }
.sv-user a { cursor: pointer; }
.sv-user a:hover, .sv-user a:focus-visible { text-decoration: underline; outline: none; }
.sv-user span { color: rgba(255,255,255,.65); font-size: 10px; font-weight: 600; }
.sv-icon-btn {
  margin-left: auto; width: 38px; height: 38px; border-radius: 50%;
  border: none; background: rgba(0,0,0,.35); color: #fff; font-size: 20px;
  display: flex; align-items: center; justify-content: center; cursor: pointer; font-family: inherit;
}
.sv-date {
  position: absolute; top: calc(72px + env(safe-area-inset-top)); left: 12px; z-index: 6;
  padding: 3px 9px; border-radius: 999px; background: rgba(0,0,0,.45);
  color: rgba(255,255,255,.9); font-size: 10px; font-weight: 700;
}
.sv-caption {
  position: absolute; left: 50%; transform: translateX(-50%); bottom: 118px; z-index: 6;
  width: min(92%, 620px); padding: 9px 12px; border-radius: 10px; background: rgba(0,0,0,.55);
  color: #fff; font-size: 13px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere;
}
.sv-nav {
  position: absolute; top: 50%; transform: translateY(-50%); z-index: 8;
  width: 38px; height: 38px; border-radius: 50%; border: none;
  background: rgba(0,0,0,.42); color: #fff; font-size: 26px; line-height: 1;
  display: flex; align-items: center; justify-content: center; cursor: pointer; font-family: inherit;
}
.sv-prev { left: 8px; }
.sv-next { right: 8px; }
.sv-bottom {
  position: absolute; bottom: 0; left: 50%; transform: translateX(-50%); z-index: 9;
  width: min(100%, 620px);
  display: flex; flex-direction: column; gap: 8px;
  padding: 14px 12px calc(12px + env(safe-area-inset-bottom));
  background: linear-gradient(to top, rgba(0,0,0,.9), rgba(0,0,0,.42) 55%, transparent);
}
.sv-reply { display: flex; align-items: center; gap: 8px; }
.sv-reply[hidden] { display: none !important; }
.sv-reply input {
  flex: 1; min-width: 0; padding: 10px 14px; border-radius: 999px;
  border: 1px solid rgba(255,255,255,.3); background: rgba(0,0,0,.35);
  color: #fff; font: inherit; font-size: 14px; outline: none;
}
.sv-reply input::placeholder { color: rgba(255,255,255,.65); }
.sv-send {
  width: 40px; height: 40px; border-radius: 50%; border: none;
  background: var(--primary, #C98300); color: #000; font-size: 16px;
  display: flex; align-items: center; justify-content: center; cursor: pointer; font-family: inherit;
}
.sv-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sv-action {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 8px 12px; border-radius: 999px; border: none;
  background: rgba(255,255,255,.12); color: #fff;
  font: inherit; font-size: 11px; font-weight: 800; cursor: pointer;
  transition: background .15s ease, transform .15s ease;
}
.sv-action:hover { background: rgba(255,255,255,.2); transform: translateY(-1px); }
.sv-action[hidden] { display: none !important; }
.sv-action.sv-liked { background: #ff3040; color: #fff; }
.sv-action.sv-like-static { pointer-events: none; opacity: .85; }
.sv-viewed { font-size: 9px; font-weight: 700; color: var(--primary, #C98300); margin-top: 1px; }
.sv-share-menu {
  position: absolute; right: 12px; bottom: calc(72px + env(safe-area-inset-bottom)); z-index: 12;
  min-width: 210px; padding: 6px; border-radius: 12px;
  background: var(--surface-solid-elev, #111); border: 1px solid var(--border, rgba(255,255,255,.15));
  box-shadow: 0 18px 50px rgba(0,0,0,.5); display: flex; flex-direction: column;
}
.sv-share-menu button {
  padding: 10px 12px; border: none; border-radius: 8px; background: none;
  color: var(--text, #fff); font: inherit; font-size: 12px; font-weight: 700;
  text-align: left; cursor: pointer;
}
.sv-share-menu button:hover { background: var(--bg-hover, rgba(255,255,255,.08)); }
.sv-sheet { position: fixed; inset: 0; z-index: 10002; display: flex; align-items: flex-end; justify-content: center; background: rgba(0,0,0,.7); }
.sv-sheet-box {
  width: 100%; max-width: 460px; max-height: 72vh;
  background: var(--surface-solid, #050505); border: 1px solid var(--border, rgba(255,255,255,.12));
  border-radius: 18px 18px 0 0; display: flex; flex-direction: column; overflow: hidden;
}
.sv-sheet-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--border-faint, rgba(255,255,255,.08)); }
.sv-sheet-head h3 { margin: 0; font-size: 14px; font-weight: 900; text-transform: uppercase; letter-spacing: .04em; }
.sv-sheet-close { width: 32px; height: 32px; border-radius: 50%; border: none; background: var(--bg-card, #111); color: var(--text, #fff); font-size: 16px; cursor: pointer; font-family: inherit; }
.sv-sheet-list { overflow-y: auto; padding: 8px; }
.sv-user-row {
  display: flex; align-items: center; gap: 10px; width: 100%;
  padding: 9px 10px; border: none; border-radius: 10px; background: none;
  color: var(--text, #fff); font: inherit; text-align: left; cursor: pointer;
}
.sv-user-row:hover { background: var(--bg-hover, rgba(255,255,255,.08)); }
.sv-user-av { width: 38px; height: 38px; border-radius: 50%; flex-shrink: 0; object-fit: cover; background: var(--bg-card, #111); display: flex; align-items: center; justify-content: center; color: var(--primary, #C98300); font-size: 11px; font-weight: 900; }
.sv-user-info { min-width: 0; display: flex; flex-direction: column; }
.sv-user-info strong { font-size: 12px; font-weight: 800; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sv-user-info span { font-size: 10px; color: var(--text-muted, #888); }
.sv-empty { padding: 24px 12px; text-align: center; font-size: 12px; color: var(--text-muted, #888); }
@media (max-width: 600px) {
  .sv-stage { width: 100vw; height: 100dvh; border-radius: 0; }
  .sv-nav { width: 34px; height: 34px; font-size: 22px; }
  .sv-caption { bottom: 128px; font-size: 12px; }
}
@media (min-width: 768px) {
  .sv-root { padding: 24px; }
  .sv-stage {
    width: var(--sv-w, min(430px, 92vw));
    height: var(--sv-h, min(760px, calc(100dvh - 48px)));
    aspect-ratio: auto;
    max-width: calc(100vw - 48px);
    max-height: calc(100dvh - 48px);
    border-radius: 20px;
    box-shadow: 0 30px 90px rgba(0,0,0,.65);
    transition: width .18s ease, height .18s ease;
  }
  .sv-top { padding-top: calc(24px + env(safe-area-inset-top)); }
  .sv-date { top: calc(74px + env(safe-area-inset-top)); }
  .sv-bottom { padding-bottom: calc(14px + env(safe-area-inset-bottom)); }
  .sv-share-menu { bottom: calc(78px + env(safe-area-inset-bottom)); }
}
@media (min-width: 640px) {
  .sv-sheet { align-items: center; }
  .sv-sheet-box { border-radius: 16px; max-height: 80vh; }
}
`;
  document.head.appendChild(style);
}

function ensureViewer(): Refs {
  if (refs && root && document.body.contains(root)) return refs;

  ensureStyles();
  ensureCloseStarStyles();

  root = document.createElement('div');
  root.className = 'sv-root';
  root.hidden = true;
  root.innerHTML = `
    <div class="sv-stage" data-sv-stage>
      <div class="sv-progress" data-sv-progress></div>
      <div class="sv-media" data-sv-media>
        <img data-sv-img alt="Historia" hidden />
        <div class="sv-text" data-sv-text hidden></div>
      </div>
      <div class="sv-top" data-sv-top>
        <div class="sv-avatar-wrap wg-star-host">
          <div class="sv-avatar" data-sv-avatar></div>
          <span class="wg-close-star sv-close-star" data-sv-close-star style="--wg-star-size:18px" role="img" aria-label="Te tiene en close friends" title="Te tiene en close friends" hidden>★</span>
        </div>
        <div class="sv-user">
          <a data-sv-name href="#"></a>
          <span data-sv-time></span>
        </div>
        <button type="button" class="sv-icon-btn" data-sv-close aria-label="Cerrar">✕</button>
      </div>
      <div class="sv-date" data-sv-date></div>
      <div class="sv-caption" data-sv-caption hidden></div>
      <button type="button" class="sv-nav sv-prev" data-sv-prev aria-label="Historia anterior">‹</button>
      <button type="button" class="sv-nav sv-next" data-sv-next aria-label="Siguiente historia">›</button>
      <div class="sv-bottom" data-sv-bottom>
        <form class="sv-reply" data-sv-reply-form>
          <input data-sv-reply-input maxlength="300" placeholder="Responde la historia..." autocomplete="off" />
          <button type="submit" class="sv-send" aria-label="Enviar respuesta">➤</button>
        </form>
        <div class="sv-actions">
          <button type="button" class="sv-action" data-sv-like>❤️ <span data-sv-like-count>0</span></button>
          <button type="button" class="sv-action" data-sv-share>↗ Compartir</button>
          <button type="button" class="sv-action" data-sv-views hidden>👁 <span data-sv-view-count>0</span></button>
          <button type="button" class="sv-action" data-sv-notify hidden>🔔 Avisos</button>
        </div>
        <div class="sv-share-menu" data-sv-share-menu hidden>
          <button type="button" data-sv-share-message>Enviar por mensaje</button>
          <button type="button" data-sv-share-copy>Copiar link</button>
          <button type="button" data-sv-share-native>Compartir…</button>
          <button type="button" data-sv-share-publish>Publicar en The Wild Times</button>
        </div>
      </div>
    </div>
    <div class="sv-sheet" data-sv-picker hidden>
      <div class="sv-sheet-box">
        <div class="sv-sheet-head">
          <h3>Enviar historia</h3>
          <button type="button" class="sv-sheet-close" data-sv-sheet-close aria-label="Cerrar">✕</button>
        </div>
        <div class="sv-sheet-list" data-sv-picker-list></div>
      </div>
    </div>
    <div class="sv-sheet" data-sv-viewers hidden>
      <div class="sv-sheet-box">
        <div class="sv-sheet-head">
          <h3>Visto por <span data-sv-viewers-count></span></h3>
          <button type="button" class="sv-sheet-close" data-sv-sheet-close aria-label="Cerrar">✕</button>
        </div>
        <div class="sv-sheet-list" data-sv-viewers-list></div>
      </div>
    </div>`;
  document.body.appendChild(root);

  const $ = (selector: string) => root!.querySelector(selector) as HTMLElement;
  const r: Refs = {
    root,
    stage: $('[data-sv-stage]'),
    progress: $('[data-sv-progress]'),
    img: $('[data-sv-img]'),
    text: $('[data-sv-text]'),
    avatar: $('[data-sv-avatar]'),
    star: $('[data-sv-close-star]'),
    name: $('[data-sv-name]'),
    time: $('[data-sv-time]'),
    date: $('[data-sv-date]'),
    caption: $('[data-sv-caption]'),
    replyForm: $('[data-sv-reply-form]'),
    replyInput: $('[data-sv-reply-input]'),
    likeBtn: $('[data-sv-like]'),
    likeCount: $('[data-sv-like-count]'),
    shareBtn: $('[data-sv-share]'),
    viewsBtn: $('[data-sv-views]'),
    viewCount: $('[data-sv-view-count]'),
    notifyBtn: $('[data-sv-notify]'),
    shareMenu: $('[data-sv-share-menu]'),
    picker: $('[data-sv-picker]'),
    pickerList: $('[data-sv-picker-list]'),
    viewers: $('[data-sv-viewers]'),
    viewersList: $('[data-sv-viewers-list]'),
    viewersCount: $('[data-sv-viewers-count]'),
  };
  refs = r;

  const stop = (el: HTMLElement) => el.addEventListener('click', (e) => e.stopPropagation());

  $('[data-sv-close]').addEventListener('click', (e) => { e.stopPropagation(); closeViewer(); });
  $('[data-sv-prev]').addEventListener('click', (e) => { e.stopPropagation(); goPrev(); });
  $('[data-sv-next]').addEventListener('click', (e) => { e.stopPropagation(); goNext(); });

  // Tap en el nombre del autor: cerrar el visor y abrir su perfil.
  r.name.addEventListener('click', (event: MouseEvent) => {
    event.stopPropagation();
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const anchor = r.name as HTMLAnchorElement;
    if (!anchor.getAttribute('href') || anchor.getAttribute('href') === '#') return;
    closeViewer();
  });

  r.stage.addEventListener('click', (event: MouseEvent) => {
    if (Date.now() - lastSwipeAt < 450) return;
    const target = event.target as Element;
    if (target.closest('button, input, form, [data-sv-top], [data-sv-bottom], .sv-share-menu, .sv-caption, .sv-date')) return;
    if (r.shareMenu && !r.shareMenu.hidden) { r.shareMenu.hidden = true; resumeTimer(); return; }
    const rect = r.stage.getBoundingClientRect();
    const x = event.clientX - rect.left;
    if (x < rect.width * 0.3) goPrev();
    else goNext();
  });

  r.stage.addEventListener('touchstart', (event: TouchEvent) => {
    if (event.touches.length !== 1) return;
    (r.stage as any).dataset.touchX = String(event.touches[0].clientX);
  }, { passive: true });
  r.stage.addEventListener('touchend', (event: TouchEvent) => {
    const start = Number((r.stage as any).dataset.touchX || 0);
    if (!start) return;
    const end = event.changedTouches[0]?.clientX ?? start;
    const delta = end - start;
    (r.stage as any).dataset.touchX = '';
    if (Math.abs(delta) > 55) {
      lastSwipeAt = Date.now();
      if (delta < 0) goNext(); else goPrev();
    }
  }, { passive: true });

  stop(r.likeBtn);
  stop(r.shareBtn);
  stop(r.viewsBtn);
  r.likeBtn.addEventListener('click', () => void toggleLike());
  r.shareBtn.addEventListener('click', () => toggleShareMenu());
  r.viewsBtn.addEventListener('click', () => void openViews());
  r.notifyBtn.addEventListener('click', (event: Event) => {
    event.stopPropagation();
    void requestStoryNotificationPermission().then(() => {
      if (refs) refs.notifyBtn.hidden = storyNotificationPermission() !== 'default';
    });
  });

  r.replyInput.addEventListener('focus', pauseTimer);
  r.replyInput.addEventListener('blur', () => { if (paused) resumeTimer(); });
  r.replyForm.addEventListener('submit', (event: Event) => {
    event.preventDefault();
    void sendReply();
  });

  $('[data-sv-share-message]').addEventListener('click', (event: Event) => {
    event.stopPropagation();
    hideShareMenu();
    void openMessagePicker();
  });
  $('[data-sv-share-copy]').addEventListener('click', (event: Event) => {
    event.stopPropagation();
    hideShareMenu();
    void copyStoryLink();
  });
  $('[data-sv-share-native]').addEventListener('click', (event: Event) => {
    event.stopPropagation();
    hideShareMenu();
    void shareNative();
  });
  $('[data-sv-share-publish]').addEventListener('click', (event: Event) => {
    event.stopPropagation();
    hideShareMenu();
    void publishStory();
  });

  root.querySelectorAll('[data-sv-sheet-close]').forEach((btn) => {
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      closeSheets();
      resumeTimer();
    });
  });
  r.picker.addEventListener('click', (event: MouseEvent) => {
    if (event.target === r.picker) { closeSheets(); resumeTimer(); }
  });
  r.viewers.addEventListener('click', (event: MouseEvent) => {
    if (event.target === r.viewers) { closeSheets(); resumeTimer(); }
  });

  document.addEventListener('keydown', (event: KeyboardEvent) => {
    if (!root || root.hidden) return;
    if (event.key === 'Escape') { closeViewer(); return; }
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    if (event.key === 'ArrowRight') { goNext(); return; }
    if (event.key === 'ArrowLeft') { goPrev(); }
  });

  window.addEventListener('resize', () => {
    if (root && !root.hidden) applyStageSize(currentMediaAspect);
  });

  return r;
}

export async function openStoryViewer(nextGroup: StoryGroup, options: ViewerOptions = {}): Promise<void> {
  if (!nextGroup || !nextGroup.stories.length) return;
  const r = ensureViewer();

  const { data } = await supabase.auth.getSession();
  meId = data?.session?.user?.id || null;
  closeOwners = meId ? await getCloseFriendOwnerIds(meId) : new Set<string>();

  group = {
    ...nextGroup,
    stories: nextGroup.stories.filter((story) => Boolean(story.media_url || story.text_content)),
    isOwn: Boolean(meId && meId === nextGroup.user.id),
  };
  if (!group.stories.length) return;

  index = Math.max(0, Math.min(options.startIndex ?? nextGroup.startIndex ?? 0, group.stories.length - 1));
  onCloseCb = options.onClose || null;
  previousBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  r.root.hidden = false;

  playUiSound('whoosh');
  await renderStory();
}

function getMediaAspect(url: string): Promise<number> {
  const cached = mediaAspectCache.get(url);
  if (cached) return Promise.resolve(cached);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const aspect = img.naturalWidth > 0 && img.naturalHeight > 0
        ? img.naturalWidth / img.naturalHeight
        : 9 / 16;
      mediaAspectCache.set(url, aspect);
      resolve(aspect);
    };
    img.onerror = () => resolve(9 / 16);
    img.src = url;
  });
}

function applyStageSize(aspect: number): void {
  if (!refs) return;
  currentMediaAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 9 / 16;

  const isDesktop = window.matchMedia('(min-width: 768px)').matches;
  if (!isDesktop) {
    refs.stage.style.removeProperty('--sv-w');
    refs.stage.style.removeProperty('--sv-h');
    return;
  }

  const maxW = Math.min(window.innerWidth * 0.9, 1100);
  const maxH = Math.min(window.innerHeight * 0.86, 820);
  let width: number;
  let height: number;

  if (currentMediaAspect >= 1.02) {
    width = Math.min(maxW, maxH * currentMediaAspect);
    height = width / currentMediaAspect;
  } else {
    height = Math.min(maxH, maxW / currentMediaAspect);
    width = height * currentMediaAspect;
  }

  refs.stage.style.setProperty('--sv-w', `${Math.round(width)}px`);
  refs.stage.style.setProperty('--sv-h', `${Math.round(height)}px`);
}

async function renderStory(): Promise<void> {
  const r = refs;
  const story = currentStory();
  if (!r || !group || !story) { closeViewer(); return; }
  const token = ++renderToken;

  const isOwn = Boolean(meId && meId === group.user.id);
  const isCloseOwner = !isOwn && ownsCloseStar(closeOwners, group.user.id);
  const ownerName = group.user.nombre || group.user.username || 'Wild Member';
  const username = group.user.username ? `@${group.user.username}` : ownerName;

  r.avatar.style.backgroundImage = group.user.avatar_url ? `url("${group.user.avatar_url}")` : '';
  r.avatar.textContent = group.user.avatar_url ? '' : ownerName.slice(0, 2).toUpperCase();
  r.star.hidden = !isCloseOwner;

  const nameEl = r.name as HTMLAnchorElement;
  nameEl.textContent = username;
  if (group.user.username) {
    nameEl.href = `/artista/${encodeURIComponent(group.user.username)}`;
    nameEl.setAttribute('aria-label', `Ver perfil de @${group.user.username}`);
  } else {
    nameEl.removeAttribute('href');
    nameEl.removeAttribute('aria-label');
  }

  r.time.textContent = timeAgo(story.created_at);
  r.date.textContent = new Date(story.created_at).toLocaleDateString('es-MX', {
    day: '2-digit', month: 'short', year: 'numeric',
  });

  if (story.media_url) {
    const aspect = await getMediaAspect(story.media_url);
    if (token !== renderToken) return;
    applyStageSize(aspect);
    r.img.src = story.media_url;
    r.img.style.objectFit = (window.matchMedia('(max-width: 600px)').matches && aspect > 1.05) ? 'contain' : 'cover';
    r.img.hidden = false;
    r.text.hidden = true;
    r.text.textContent = '';
    r.text.style.background = '';
  } else {
    applyStageSize(9 / 16);
    r.img.hidden = true;
    r.img.removeAttribute('src');
    r.text.hidden = false;
    r.text.textContent = story.text_content || '';
    r.text.style.background = story.background || 'linear-gradient(135deg,#C98300,#8A0303)';
  }

  r.caption.textContent = story.caption || '';
  r.caption.hidden = !story.caption;

  r.progress.innerHTML = group.stories.map((_, i) => {
    const cls = i < index ? 'sv-done' : i === index ? 'sv-seg-active' : '';
    return `<span class="${cls}"></span>`;
  }).join('');

  r.replyForm.hidden = !meId || isOwn;
  r.likeBtn.hidden = false;
  r.likeBtn.classList.toggle('sv-like-static', isOwn);
  r.viewsBtn.hidden = !isOwn;
  r.likeBtn.classList.remove('sv-liked');
  r.likeCount.textContent = '0';
  r.viewCount.textContent = '0';

  const notifSupported = storyNotificationsSupported();
  const notifPermission = storyNotificationPermission();
  r.notifyBtn.hidden = !isOwn || !notifSupported || notifPermission !== 'default';
  if (isOwn && notifSupported && notifPermission === 'default') {
    try {
      if (!sessionStorage.getItem('wg-story-notif-hint')) {
        sessionStorage.setItem('wg-story-notif-hint', '1');
        showToast('Activa 🔔 Avisos para enterarte de los likes');
      }
    } catch (_err) { /* noop */ }
  }

  closeSheets();
  hideShareMenu();
  paused = false;

  if (meId && !isOwn) void markViewed(story);
  if (meId) void loadLikeState(story, token);
  if (isOwn) void loadViewCount(story, token);
  subscribeStoryLikes(story);

  startTimer();
}

async function markViewed(story: StoryItem): Promise<void> {
  if (!meId || !group || meId === group.user.id) return;

  // Respaldo inmediato local: el anillo blanco no depende de la red.
  markStorySeenLocal(story.id);
  window.dispatchEvent(new CustomEvent('wg:story-viewed', {
    detail: { storyId: story.id, userId: group.user.id },
  }));

  try {
    const { error } = await supabase.from('story_views').upsert(
      { story_id: story.id, viewer_id: meId },
      { onConflict: 'story_id,viewer_id', ignoreDuplicates: true }
    );
    if (error) {
      // Fallback por si el ON CONFLICT no está disponible en el proyecto.
      const { error: insertError } = await supabase
        .from('story_views')
        .insert({ story_id: story.id, viewer_id: meId });
      if (insertError && insertError.code !== '23505') {
        console.warn('[stories] No se pudo registrar la vista:', error.message, insertError.message);
      }
    }
  } catch (err) {
    console.warn('[stories] Vista no registrada:', err);
  }
}

async function loadLikeState(story: StoryItem, token: number): Promise<void> {
  if (!refs) return;
  let count = 0;
  let mine = false;
  try {
    const [countRes, mineRes] = await Promise.all([
      supabase.from('story_likes').select('*', { count: 'exact', head: true }).eq('story_id', story.id),
      meId
        ? supabase.from('story_likes').select('story_id').eq('story_id', story.id).eq('user_id', meId).maybeSingle()
        : Promise.resolve({ data: null } as any),
    ]);
    count = typeof countRes.count === 'number' ? countRes.count : 0;
    mine = Boolean(mineRes?.data);
  } catch (err) {
    console.warn('[stories] No se pudieron cargar los likes:', err);
  }
  if (token !== renderToken || !refs) return;
  liked = mine;
  likeCount = count;
  refs.likeCount.textContent = String(count);
  refs.likeBtn.classList.toggle('sv-liked', mine);
}

async function loadViewCount(story: StoryItem, token: number): Promise<void> {
  if (!refs) return;
  try {
    const { count } = await supabase
      .from('story_views')
      .select('*', { count: 'exact', head: true })
      .eq('story_id', story.id);
    if (token !== renderToken || !refs) return;
    refs.viewCount.textContent = String(count || 0);
  } catch (err) {
    console.warn('[stories] No se pudieron cargar las vistas:', err);
  }
}

function stopLikeChannel(): void {
  if (likeChannel) {
    try { void supabase.removeChannel(likeChannel); } catch (_err) { /* noop */ }
    likeChannel = null;
  }
  likeChannelStoryId = null;
}

function subscribeStoryLikes(story: StoryItem): void {
  stopLikeChannel();
  if (!story?.id) return;
  likeChannelStoryId = story.id;

  try {
    likeChannel = supabase
      .channel(`wg-sv-likes-${story.id}-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'story_likes', filter: `story_id=eq.${story.id}` },
        (payload: any) => {
          if (likeChannelStoryId !== story.id) return;
          if (payload?.new?.user_id === meId) return;
          likeCount += 1;
          if (refs) refs.likeCount.textContent = String(likeCount);
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'story_likes', filter: `story_id=eq.${story.id}` },
        (payload: any) => {
          if (likeChannelStoryId !== story.id) return;
          if (payload?.old?.user_id === meId) return;
          likeCount = Math.max(0, likeCount - 1);
          if (refs) refs.likeCount.textContent = String(likeCount);
        }
      )
      .subscribe();
  } catch (err) {
    console.warn('[stories] Realtime de likes no disponible:', err);
  }
}

async function toggleLike(): Promise<void> {
  const story = currentStory();
  if (!story || !refs) return;
  if (!meId) {
    showToast('Inicia sesión para dar like', { type: 'error' });
    return;
  }
  if (group && meId === group.user.id) return;

  try {
    if (liked) {
      const { error } = await supabase.from('story_likes').delete()
        .eq('story_id', story.id).eq('user_id', meId);
      if (error) throw error;
      liked = false;
      likeCount = Math.max(0, likeCount - 1);
      playUiSound('toggle');
    } else {
      const { error } = await supabase.from('story_likes').insert({ story_id: story.id, user_id: meId });
      if (error) throw error;
      liked = true;
      likeCount += 1;
      playUiSound('pop');
    }
    refs.likeCount.textContent = String(likeCount);
    refs.likeBtn.classList.toggle('sv-liked', liked);
  } catch (err: any) {
    console.warn('[stories] Like:', err);
    showToast('No se pudo guardar el like', { type: 'error' });
  }
}

async function sendReply(): Promise<void> {
  const story = currentStory();
  const text = (refs?.replyInput as HTMLInputElement | undefined)?.value?.trim();
  if (!story || !group || !text) return;
  if (!meId) {
    showToast('Inicia sesión para responder', { type: 'error' });
    return;
  }

  const { data: conversationId, error } = await supabase.rpc('get_or_create_direct_conversation', {
    p_target: group.user.id,
  });
  if (error || !conversationId) {
    showToast(error?.message || 'No se pudo abrir el chat', { type: 'error' });
    return;
  }

  const { error: sendError } = await supabase.from('messages').insert({
    conversation_id: conversationId,
    sender_id: meId,
    content: text,
    metadata: {
      type: 'story_reply',
      story_id: story.id,
      media_url: story.media_url || null,
      text_content: story.text_content || null,
      background: story.background || null,
      caption: story.caption || null,
      story_owner: group.user.username || null,
      story_created_at: story.created_at || null,
      close_friends_only: Boolean(story.close_friends_only),
    },
  });
  if (sendError) {
    showToast('No se pudo enviar la respuesta', { type: 'error' });
    return;
  }

  const input = refs?.replyInput as HTMLInputElement | undefined;
  if (input) input.value = '';
  showToast('Respuesta enviada');
  playUiSound('message');
  resumeTimer();
}

function toggleShareMenu(): void {
  if (!refs) return;
  const willOpen = refs.shareMenu.hidden;
  refs.shareMenu.hidden = !willOpen;
  if (willOpen) pauseTimer();
  else resumeTimer();
}

function hideShareMenu(): void {
  if (refs?.shareMenu) refs.shareMenu.hidden = true;
}

async function openMessagePicker(): Promise<void> {
  if (!refs) return;
  if (!meId) {
    showToast('Inicia sesión para enviar historias', { type: 'error' });
    resumeTimer();
    return;
  }
  refs.pickerList.innerHTML = '<p class="sv-empty">Cargando contactos…</p>';
  refs.picker.hidden = false;
  pauseTimer();

  const { data, error } = await supabase.rpc('get_message_candidates');
  if (error) {
    refs.pickerList.innerHTML = `<p class="sv-empty">${esc(error.message || 'No se pudieron cargar los contactos')}</p>`;
    return;
  }

  const users = (data || []) as any[];
  if (!users.length) {
    refs.pickerList.innerHTML = '<p class="sv-empty">No hay usuarios disponibles para enviar. Recuerda: fans solo pueden escribir a otros fans.</p>';
    return;
  }

  refs.pickerList.innerHTML = users.map((user) => `
    <button type="button" class="sv-user-row" data-send-to="${esc(user.id)}">
      <span class="wg-star-host">
        ${user.avatar_url
          ? `<img class="sv-user-av" src="${esc(user.avatar_url)}" alt="" loading="lazy" />`
          : `<span class="sv-user-av">${esc((user.nombre || user.username || '?').slice(0, 2).toUpperCase())}</span>`}
        ${closeStarMarkup(closeOwners, user.id, 'sv-user-star', 16)}
      </span>
      <span class="sv-user-info">
        <strong>${esc(user.nombre || user.username || 'Usuario')}</strong>
        <span>@${esc(user.username || '')} · ${esc(user.role || 'fan')}</span>
      </span>
    </button>`).join('');

  const pickerList = refs.pickerList as HTMLElement;
  pickerList.querySelectorAll<HTMLElement>('[data-send-to]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.sendTo || '';
      const targetName = users.find((u) => u.id === targetId)?.nombre || 'usuario';
      void sendStoryToUser(targetId, targetName);
    });
  });
}

async function sendStoryToUser(userId: string, userName: string): Promise<void> {
  const story = currentStory();
  if (!story || !meId || !userId) return;

  const { data: conversationId, error } = await supabase.rpc('get_or_create_direct_conversation', {
    p_target: userId,
  });
  if (error || !conversationId) {
    showToast(error?.message || 'No se pudo abrir el chat', { type: 'error' });
    return;
  }

  const { error: sendError } = await supabase.from('messages').insert({
    conversation_id: conversationId,
    sender_id: meId,
    content: `Te comparto esta historia: ${storyLink(story)}`,
  });
  if (sendError) {
    showToast('No se pudo enviar la historia', { type: 'error' });
    return;
  }

  closeSheets();
  showToast(`Historia enviada a ${userName}`);
  playUiSound('message');
  resumeTimer();
}

async function copyStoryLink(): Promise<void> {
  const story = currentStory();
  if (!story) return;
  try {
    await navigator.clipboard.writeText(storyLink(story));
    showToast('Link copiado');
    playUiSound('share');
  } catch {
    showToast('No se pudo copiar el link', { type: 'error' });
  }
  resumeTimer();
}

async function shareNative(): Promise<void> {
  const story = currentStory();
  if (!story || !group) return;
  const url = storyLink(story);
  if (navigator.share) {
    try {
      await navigator.share({
        title: `Historia de ${group.user.username || 'Wild Gvng'}`,
        text: story.caption || 'Mira esta historia en Wild Gvng',
        url,
      });
    } catch {
      // usuario canceló: no copiamos ni mostramos toast
    }
    resumeTimer();
    return;
  }
  await copyStoryLink();
}

async function publishStory(): Promise<void> {
  const story = currentStory();
  if (!story || !group || !meId) {
    showToast('Inicia sesión para publicar', { type: 'error' });
    return;
  }
  try {
    const { error } = await supabase.from('crew_posts').insert({
      author_id: meId,
      content: `Historia de @${group.user.username || 'la crew'}\n${storyLink(story)}`,
      image_url: story.media_url || null,
      post_type: 'general',
      status: 'published',
      published_at: new Date().toISOString(),
    });
    if (error) throw error;
    showToast('Publicado en The Wild Times');
    playUiSound('share');
  } catch (err: any) {
    console.warn('[stories] Publicar:', err);
    showToast('Solo el staff puede publicar historias en el feed', { type: 'error' });
  }
  resumeTimer();
}

async function openViews(): Promise<void> {
  const story = currentStory();
  if (!story || !refs || !group || meId !== group.user.id) return;

  refs.viewers.hidden = false;
  pauseTimer();
  stopViewersTick();

  const cached = viewersCache.get(story.id);
  if (cached && Date.now() - cached.at < 15000) {
    refs.viewersCount.textContent = String(cached.viewers.length);
    refs.viewCount.textContent = String(cached.viewers.length);
    renderViewersList(cached.viewers);
    return;
  }

  refs.viewersList.innerHTML = '<p class="sv-empty">Cargando vistas…</p>';

  const { data, error } = await supabase.rpc('get_story_viewers', { p_story_id: story.id });
  if (error) {
    refs.viewersList.innerHTML = `<p class="sv-empty">${esc(error.message || 'No se pudieron cargar las vistas')}</p>`;
    return;
  }

  const viewers = (data || []) as any[];
  viewersCache.set(story.id, { at: Date.now(), viewers });
  refs.viewersCount.textContent = String(viewers.length);
  refs.viewCount.textContent = String(viewers.length);

  if (!viewers.length) {
    refs.viewersList.innerHTML = '<p class="sv-empty">Aún nadie ha visto esta historia.</p>';
    return;
  }

  renderViewersList(viewers);
}

function plural(value: number, singular: string, pluralWord: string): string {
  return `${value} ${value === 1 ? singular : pluralWord}`;
}

function formatViewedAt(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const total = Math.max(0, Math.floor((Date.now() - then) / 1000));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;

  const parts: string[] = [];
  if (days) parts.push(plural(days, 'día', 'días'));
  if (hours) parts.push(plural(hours, 'hora', 'horas'));
  if (minutes) parts.push(plural(minutes, 'minuto', 'minutos'));
  if (seconds || parts.length === 0) parts.push(plural(seconds, 'segundo', 'segundos'));

  const phrase = parts.length === 1
    ? parts[0]
    : `${parts.slice(0, -1).join(' ')} y ${parts[parts.length - 1]}`;
  return `Visto hace ${phrase}`;
}

function renderViewersList(viewers: any[]): void {
  if (!refs) return;
  refs.viewersList.innerHTML = viewers.map((viewer) => `
    <div class="sv-user-row">
      <span class="wg-star-host">
        ${viewer.avatar_url
          ? `<img class="sv-user-av" src="${esc(viewer.avatar_url)}" alt="" loading="lazy" />`
          : `<span class="sv-user-av">${esc((viewer.nombre || viewer.username || '?').slice(0, 2).toUpperCase())}</span>`}
        ${closeStarMarkup(closeOwners, viewer.id, 'sv-user-star', 16)}
      </span>
      <span class="sv-user-info">
        <strong>${esc(viewer.nombre || viewer.username || 'Usuario')}</strong>
        <span>@${esc(viewer.username || '')}</span>
        <span class="sv-viewed" data-sv-viewed-at="${esc(viewer.viewed_at)}">${esc(formatViewedAt(viewer.viewed_at))}</span>
      </span>
    </div>`).join('');
  startViewersTick();
}

function updateViewersTimes(): void {
  if (!refs) return;
  const viewersList = refs.viewersList as HTMLElement;
  viewersList.querySelectorAll<HTMLElement>('[data-sv-viewed-at]').forEach((el) => {
    const iso = el.dataset.svViewedAt;
    if (iso) el.textContent = formatViewedAt(iso);
  });
}

function startViewersTick(): void {
  stopViewersTick();
  updateViewersTimes();
  viewersTick = window.setInterval(updateViewersTimes, 1000);
}

function stopViewersTick(): void {
  if (viewersTick) {
    window.clearInterval(viewersTick);
    viewersTick = undefined;
  }
}

function closeSheets(): void {
  if (!refs) return;
  refs.picker.hidden = true;
  refs.viewers.hidden = true;
  stopViewersTick();
}

function startTimer(): void {
  stopTimer();
  if (!refs) return;
  const active = refs.progress.querySelector('.sv-seg-active') as HTMLElement | null;
  if (active) {
    active.classList.remove('sv-run', 'sv-paused');
    void active.offsetWidth;
    active.classList.add('sv-run');
  }
  timer = window.setTimeout(() => goNext(), STORY_MS);
}

function stopTimer(): void {
  if (timer) {
    window.clearTimeout(timer);
    timer = undefined;
  }
}

function pauseTimer(): void {
  if (paused) return;
  paused = true;
  stopTimer();
  if (refs) {
    refs.progress.querySelector('.sv-seg-active')?.classList.add('sv-paused');
  }
}

function resumeTimer(): void {
  if (!paused) return;
  paused = false;
  startTimer();
}

function goNext(): void {
  if (!group) return;
  if (index >= group.stories.length - 1) {
    closeViewer();
    return;
  }
  index += 1;
  playUiSound('tap');
  void renderStory();
}

function goPrev(): void {
  if (!group) return;
  if (index > 0) {
    index -= 1;
    playUiSound('tap');
    void renderStory();
  }
}

function closeViewer(): void {
  stopTimer();
  stopLikeChannel();
  stopViewersTick();
  closeSheets();
  hideShareMenu();
  if (refs) {
    refs.root.hidden = true;
    refs.img.removeAttribute('src');
    refs.text.textContent = '';
    refs.progress.innerHTML = '';
    refs.pickerList.innerHTML = '';
    refs.viewersList.innerHTML = '';
  }
  document.body.style.overflow = previousBodyOverflow;

  const url = new URL(window.location.href);
  if (url.searchParams.has('story')) {
    url.searchParams.delete('story');
    window.history.replaceState({}, '', url.pathname + (url.search ? url.search : '') + url.hash);
  }

  group = null;
  index = 0;
  meId = null;
  const cb = onCloseCb;
  onCloseCb = null;
  if (cb) cb();
}
