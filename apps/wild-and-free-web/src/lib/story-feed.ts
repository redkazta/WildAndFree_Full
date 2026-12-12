// Barra de historias de The Wild Times: muestra a las personas que sigues,
// 2 burbujas visibles, deslizable, y abre el visor con vistas/likes/respuestas.

import { supabase } from './supabase';
import { openStoryViewer, type StoryGroup, type StoryItem, type StoryUser } from './story-viewer';
import { openStoryComposer } from './story-composer';
import {
  requestStoryNotificationPermission,
  storyNotificationPermission,
  storyNotificationsSupported,
} from './story-notifications';
import { getSeenStoryIdsLocal } from './story-seen';
import { closeStarMarkup, ensureCloseStarStyles, getCloseFriendOwnerIds } from './close-friends';

const STYLE_ID = 'wg-story-feed-style';
const PROFILE_FIELDS = 'id, username, nombre, avatar_url';

let rootEl: HTMLElement | null = null;
let groups: StoryGroup[] = [];
let closeOwners = new Set<string>();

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
.sf[hidden] { display: none !important; }
.sf-head {
  display: flex; align-items: center; justify-content: space-between;
  border-bottom: 1px solid var(--border-faint, var(--border)); padding-bottom: 7px; margin-bottom: 12px;
}
.sf-head h2 {
  margin: 0; font-size: 13px; font-weight: 900; letter-spacing: .22em;
  text-transform: uppercase; color: var(--text-secondary, var(--text-muted));
}
.sf-head-right { display: flex; align-items: center; gap: 8px; }
.sf-head span {
  display: inline-flex; align-items: center; justify-content: center;
  min-width: 24px; height: 24px; padding: 0 8px; border-radius: 999px;
  background: color-mix(in srgb, var(--primary, #C98300) 16%, transparent);
  font-size: 11px; color: var(--primary, #C98300); font-weight: 900;
}
.sf-bell {
  border: none; background: none; padding: 2px; cursor: pointer;
  font-size: 13px; line-height: 1; font-family: inherit;
}
.sf-bell:hover { transform: scale(1.12); }
.sf-row {
  display: flex; gap: 10px; overflow-x: auto; padding: 2px 2px 8px;
  scroll-snap-type: x mandatory; scrollbar-width: none;
}
.sf-row::-webkit-scrollbar { display: none; }
.sf-item {
  flex: 0 0 calc(50% - 5px); min-width: 0; scroll-snap-align: start;
  display: flex; flex-direction: column; align-items: center; gap: 7px;
  padding: 0; border: none; background: none; color: inherit;
  font: inherit; cursor: pointer;
}
.sf-avatar { position: relative; display: flex; }
.sf-avatar.wg-star-host > .wg-close-star { bottom: 4px; }
.sf-ring {
  position: relative; width: 68px; height: 68px; border-radius: 50%;
  /* El anillo navideño se aporta desde la página; aquí se conserva el degradado base. */
  padding: 3px; background: linear-gradient(140deg, #FF5C5C 0%, #FFD166 55%, #C98300 100%);
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 6px 16px rgba(201, 131, 0, .18);
  transition: transform .18s ease, box-shadow .18s ease;
}
.sf-item:hover .sf-ring { transform: translateY(-2px); box-shadow: 0 10px 22px rgba(201, 131, 0, .28); }
.sf-ring img {
  width: 100%; height: 100%; border-radius: 50%; object-fit: cover;
  border: 2px solid var(--bg, #000); display: block;
}
.sf-ph {
  width: 100%; height: 100%; border-radius: 50%;
  border: 2px solid var(--bg, #000); background: var(--bg-card, #111);
  display: flex; align-items: center; justify-content: center;
  color: var(--primary, #C98300); font-size: 13px; font-weight: 900;
}
.sf-ring--own { background: linear-gradient(135deg, #FF5C5C 0%, #FFD166 100%); }
.sf-ring--seen {
  background: rgba(255, 255, 255, 0.7);
}
[data-theme="light"] .sf-ring--seen {
  background: rgba(0, 0, 0, 0.3);
}
.sf-ring--seen img, .sf-ring--seen .sf-ph { opacity: 0.82; }
.sf-ring--seen .sf-count { background: var(--text-muted, #9ca3af); color: var(--bg, #000); }
.sf-count {
  position: absolute; right: -2px; bottom: -2px; min-width: 22px; height: 22px;
  border-radius: 999px; background: var(--primary, #C98300); color: #000;
  font-size: 10px; font-weight: 900; display: flex; align-items: center; justify-content: center;
  border: 2px solid var(--bg, #000); padding: 0 3px;
}
.sf-name {
  max-width: 100%; font-size: 11px; font-weight: 800; text-transform: uppercase;
  letter-spacing: .04em; color: var(--text-muted);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.sf-item:hover .sf-name { color: var(--primary); }
.sf-item:focus-visible { outline: 2px solid var(--primary); outline-offset: 3px; border-radius: 10px; }
.sf-row-wrap { position: relative; }
.sf-arrow {
  position: absolute; top: 36px; transform: translateY(-50%); z-index: 2;
  width: 30px; height: 30px; border-radius: 50%;
  border: 1px solid var(--border-muted); background: var(--bg); color: var(--text);
  font-family: inherit; font-size: 18px; line-height: 1;
  display: flex; align-items: center; justify-content: center; cursor: pointer;
}
.sf-arrow--prev { left: -8px; }
.sf-arrow--next { right: -8px; }
.sf-arrow:hover { border-color: var(--primary); color: var(--primary); }
.sf-add {
  width: 34px; height: 34px; border-radius: 50%;
  border: 1px solid var(--border-muted); background: var(--bg-card); color: var(--text);
  font-family: inherit; font-size: 16px; line-height: 1; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center;
}
.sf-add:hover { border-color: var(--primary); color: var(--primary); }
@media (max-width: 1023px), (pointer: coarse) {
  .sf-arrow { display: none; }
}
@media (min-width: 1024px) {
  .sf-ring { width: 72px; height: 72px; }
}
/* Barra ancha del feed principal */
.sf--wide .sf-head { border-bottom: 0; padding-bottom: 0; margin-bottom: 8px; }
.sf--wide .sf-head h2 { font-size: 13px; letter-spacing: 0.22em; }
.sf--wide .sf-head-right { gap: 10px; }
.sf--wide .sf-head-right > span { font-size: 9px; }
.sf--wide .sf-row { gap: 16px; padding: 2px 2px 8px; scroll-snap-type: x proximity; }
.sf--wide .sf-row--fill { justify-content: space-evenly; overflow-x: hidden; scroll-snap-type: none; }
.sf-wrap--fill .sf-arrow { display: none; }
.sf--wide .sf-item { flex: 0 0 84px; scroll-snap-align: start; }
.sf--wide .sf-ring {
  width: 72px; height: 72px;
  transition: transform 0.18s ease, box-shadow 0.18s ease;
  box-shadow: 0 8px 20px rgba(201, 131, 0, .22);
}
.sf--wide .sf-item:hover .sf-ring { transform: translateY(-2px) scale(1.03); }
.sf--wide .sf-item:active .sf-ring { transform: scale(0.97); }
.sf--wide .sf-name { max-width: 84px; font-size: 11.5px; letter-spacing: 0.02em; }
.sf--wide .sf-count { min-width: 22px; height: 22px; font-size: 10px; }
@media (max-width: 1023px) {
  .sf--wide .sf-item { flex-basis: 76px; }
  .sf--wide .sf-ring { width: 66px; height: 66px; }
  .sf--wide .sf-name { max-width: 76px; font-size: 11px; }
  .sf--wide .sf-row--fill .sf-item { flex-basis: 76px; }
}
`;
  document.head.appendChild(style);
}

function timeOfLatest(group: StoryGroup): number {
  return group.stories.reduce((max, story) => {
    const value = new Date(story.created_at).getTime();
    return Number.isFinite(value) && value > max ? value : max;
  }, 0);
}

async function fetchActiveStories(userIds?: string[]): Promise<StoryItem[]> {
  const baseColumns = 'id, user_id, media_url, text_content, background, caption, created_at, expires_at';
  const columns = `${baseColumns}, close_friends_only`;
  const now = new Date().toISOString();

  async function runQuery(selectColumns: string, users: string[] | null) {
    let query = supabase
      .from('stories')
      .select(selectColumns)
      .gt('expires_at', now)
      .order('created_at', { ascending: true });
    if (users) query = query.in('user_id', users);
    else query = query.limit(300);
    return query;
  }

  // Sin filtro: todas las historias activas de la crew (incluye invitados).
  if (!userIds) {
    let { data, error } = await runQuery(columns, null);
    if (error && /close_friends_only|column/i.test(error.message || '')) {
      ({ data, error } = await runQuery(baseColumns, null));
    }
    if (error) {
      console.warn('[story-feed] No se pudieron cargar las historias:', error.message);
      return [];
    }
    return (data || []) as StoryItem[];
  }

  if (!userIds.length) return [];
  const rows: StoryItem[] = [];
  for (let i = 0; i < userIds.length; i += 100) {
    const chunk = userIds.slice(i, i + 100);
    let { data, error } = await runQuery(columns, chunk);
    if (error && /close_friends_only|column/i.test(error.message || '')) {
      ({ data, error } = await runQuery(baseColumns, chunk));
    }

    if (error) {
      console.warn('[story-feed] No se pudieron cargar las historias:', error.message);
      continue;
    }
    rows.push(...((data || []) as StoryItem[]));
  }
  return rows;
}

async function fetchSeenIds(storyIds: string[], meId: string): Promise<Set<string>> {
  const seen = getSeenStoryIdsLocal(storyIds);
  if (!storyIds.length) return seen;

  for (let i = 0; i < storyIds.length; i += 100) {
    const chunk = storyIds.slice(i, i + 100);
    const { data, error } = await supabase
      .from('story_views')
      .select('story_id')
      .eq('viewer_id', meId)
      .in('story_id', chunk);
    if (error) {
      // Si aún no se corrió la migración, no rompemos la barra.
      console.warn('[story-feed] Sin tabla de vistas:', error.message);
      return seen;
    }
    (data || []).forEach((row: any) => seen.add(row.story_id));
  }
  return seen;
}

function syncShelfLayout(): void {
  const row = rootEl?.querySelector('.sf-row') as HTMLElement | null;
  if (!row) return;
  const wrap = row.closest('.sf-row-wrap') as HTMLElement | null;
  const items = row.querySelectorAll('.sf-item').length;
  if (!items) return;

  const mobile = window.matchMedia('(max-width: 1023px)').matches;
  const itemWidth = mobile ? 76 : 84;
  const gap = 16;
  const needed = items * itemWidth + Math.max(0, items - 1) * gap;
  const fits = needed <= row.clientWidth - 4;

  row.classList.toggle('sf-row--fill', fits);
  wrap?.classList.toggle('sf-wrap--fill', fits);
}

let shelfResizeBound = false;
function bindShelfResize(): void {
  if (shelfResizeBound) return;
  shelfResizeBound = true;
  window.addEventListener('resize', () => {
    window.requestAnimationFrame(syncShelfLayout);
  }, { passive: true });
}

function renderShelf(meId: string): void {
  if (!rootEl) return;
  if (!groups.length) {
    rootEl.hidden = true;
    rootEl.innerHTML = '';
    return;
  }

  const totalUsers = groups.length;
  const canAskNotifications =
    groups.some((group) => group.user.id === meId) &&
    storyNotificationsSupported() &&
    storyNotificationPermission() === 'default';

  rootEl.hidden = false;
  rootEl.innerHTML = `
    <div class="sf-head">
      <h2>📸 Historias</h2>
      <div class="sf-head-right">
        ${meId ? '<button type="button" class="sf-add" data-story-create title="Publicar historia" aria-label="Publicar historia">＋</button>' : ''}
        ${canAskNotifications ? '<button type="button" class="sf-bell" data-story-notify title="Activar avisos de likes" aria-label="Activar avisos de likes">🔔</button>' : ''}
        <span>${totalUsers}</span>
      </div>
    </div>
    <div class="sf-row-wrap">
      <button type="button" class="sf-arrow sf-arrow--prev" data-sf-scroll="-1" aria-label="Historias anteriores">‹</button>
      <div class="sf-row" role="list">
        ${groups.map((group) => {
          const user = group.user;
          const isOwn = user.id === meId;
          const label = isOwn ? 'Tu historia' : (user.username ? `@${user.username}` : (user.nombre || 'Crew'));
          const count = group.stories.length;
          const ringClass = isOwn ? 'sf-ring--own' : (group.hasUnseen ? '' : 'sf-ring--seen');
          return `
            <button type="button" class="sf-item" role="listitem" data-story-user="${esc(user.id)}" aria-label="Ver historias de ${esc(label)}">
              <span class="sf-avatar wg-star-host">
                <span class="sf-ring ${ringClass}">
                  ${user.avatar_url
                    ? `<img src="${esc(user.avatar_url)}" alt="" loading="lazy" />`
                    : `<span class="sf-ph">${esc((user.nombre || user.username || '?').slice(0, 2).toUpperCase())}</span>`}
                  ${count > 1 ? `<span class="sf-count">${count}</span>` : ''}
                </span>
                ${closeStarMarkup(closeOwners, isOwn ? null : user.id, 'sf-close-star', 22)}
              </span>
              <span class="sf-name">${esc(label)}</span>
            </button>`;
        }).join('')}
      </div>
      <button type="button" class="sf-arrow sf-arrow--next" data-sf-scroll="1" aria-label="Más historias">›</button>
    </div>`;

  window.requestAnimationFrame(syncShelfLayout);
}

function getProfileDirectory(): any[] {
  try {
    const el = document.getElementById('wg-profile-directory');
    if (!el?.textContent) return [];
    const parsed = JSON.parse(el.textContent);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function loadAndRender(meId: string | null): Promise<void> {
  if (!rootEl) return;

  const [{ data: profiles }, allStories, followsRes, owners] = await Promise.all([
    supabase
      .from('profiles')
      .select(PROFILE_FIELDS)
      .not('username', 'is', null)
      .limit(500),
    fetchActiveStories(),
    meId
      ? supabase.from('follows').select('following_id').eq('follower_id', meId).limit(500)
      : Promise.resolve({ data: [] as any[] }),
    meId ? getCloseFriendOwnerIds(meId) : Promise.resolve(new Set<string>()),
  ]);

  closeOwners = owners instanceof Set ? owners : new Set<string>();

  const followedIds = new Set<string>();
  ((followsRes as any)?.data || []).forEach((row: any) => {
    if (row?.following_id) followedIds.add(row.following_id);
  });

  // Con sesión: historias de la gente que sigues + las tuyas.
  // Si no hay seguidas (o no hay sesión), se muestra toda la crew activa.
  let stories = allStories;
  if (meId) {
    const allowed = new Set<string>([meId, ...followedIds, ...closeOwners]);
    const connected = allStories.filter((story) => allowed.has(story.user_id));
    if (connected.length > 0) stories = connected;
  }

  if (!stories.length) {
    groups = [];
    renderShelf(meId || '');
    return;
  }

  const seen = meId
    ? await fetchSeenIds(stories.map((story) => story.id), meId)
    : new Set<string>();

  const byUser = new Map<string, StoryItem[]>();
  stories.forEach((story) => {
    if (!byUser.has(story.user_id)) byUser.set(story.user_id, []);
    byUser.get(story.user_id)!.push(story);
  });

  // Directorio generado en build + perfiles en vivo (por si RLS limita la lectura).
  const profileById = new Map<string, any>();
  getProfileDirectory().forEach((profile: any) => {
    if (profile?.id) profileById.set(profile.id, profile);
  });
  (profiles || []).forEach((profile: any) => profileById.set(profile.id, profile));

  const next: StoryGroup[] = [];
  byUser.forEach((list, userId) => {
    const profile = profileById.get(userId);
    if (!profile || !profile.username) return;
    const isOwn = Boolean(meId && userId === meId);
    const firstUnseen = list.findIndex((story) => !seen.has(story.id));
    const hasUnseen = isOwn || firstUnseen >= 0;
    const user: StoryUser = {
      id: profile.id,
      username: profile.username,
      nombre: profile.nombre,
      avatar_url: profile.avatar_url,
    };
    next.push({
      user,
      stories: list,
      isOwn,
      hasUnseen,
      closeOnly: list.some((story) => Boolean(story.close_friends_only)),
      startIndex: firstUnseen >= 0 ? firstUnseen : 0,
    });
  });

  const tier = (group: StoryGroup): number =>
    group.isOwn ? 0 : followedIds.has(group.user.id) ? 1 : 2;

  next.sort((a, b) => {
    const tierDiff = tier(a) - tier(b);
    if (tierDiff !== 0) return tierDiff;
    const aUnseen = a.hasUnseen ? 1 : 0;
    const bUnseen = b.hasUnseen ? 1 : 0;
    if (aUnseen !== bUnseen) return bUnseen - aUnseen;
    return timeOfLatest(b) - timeOfLatest(a);
  });

  groups = next;
  renderShelf(meId || '');
}

async function openSharedStory(storyId: string, meId: string | null): Promise<void> {
  try {
    const { data: story, error } = await supabase
      .from('stories')
      .select('id, user_id, media_url, text_content, background, caption, created_at, expires_at')
      .eq('id', storyId)
      .maybeSingle();

    if (error || !story) return;

    const [{ data: profile }, active] = await Promise.all([
      supabase.from('profiles').select(PROFILE_FIELDS).eq('id', story.user_id).maybeSingle(),
      fetchActiveStories([story.user_id]),
    ]);
    const directoryProfile = getProfileDirectory().find((item: any) => item.id === story.user_id) || null;
    const resolved = profile || directoryProfile;
    if (!resolved) return;

    const list = active.length ? active : [story as StoryItem];
    const startIndex = Math.max(0, list.findIndex((item) => item.id === story.id));
    const user: StoryUser = {
      id: resolved.id,
      username: resolved.username,
      nombre: resolved.nombre,
      avatar_url: resolved.avatar_url,
    };

    await openStoryViewer(
      { user, stories: list, isOwn: Boolean(meId && meId === resolved.id) },
      {
        startIndex,
        onClose: () => {
          if (meId && rootEl) void loadAndRender(meId);
        },
      }
    );
  } catch (err) {
    console.warn('[story-feed] No se pudo abrir la historia compartida:', err);
  }
}

export async function initStoryFeed(containerId = 'story-feed'): Promise<void> {
  const root = document.getElementById(containerId);
  if (!root) return;
  rootEl = root;
  ensureStyles();
  ensureCloseStarStyles();
  bindShelfResize();

  const { data: { session } } = await supabase.auth.getSession();
  const meId = session?.user?.id || null;

  const sharedStoryId = new URLSearchParams(window.location.search).get('story');

  await loadAndRender(meId);
  if (sharedStoryId) await openSharedStory(sharedStoryId, meId);

  if (rootEl && rootEl.dataset.bound !== '1') {
    rootEl.dataset.bound = '1';
    rootEl.addEventListener('click', (event) => {
      const target = event.target as Element | null;

      const scrollBtn = target?.closest('[data-sf-scroll]') as HTMLElement | null;
      if (scrollBtn) {
        event.preventDefault();
        const row = rootEl?.querySelector('.sf-row') as HTMLElement | null;
        if (row) {
          const dir = Number(scrollBtn.dataset.sfScroll) || 1;
          row.scrollBy({ left: dir * Math.max(200, row.clientWidth * 0.8), behavior: 'smooth' });
        }
        return;
      }

      const createBtn = target?.closest('[data-story-create]') as HTMLElement | null;
      if (createBtn) {
        event.preventDefault();
        if (!meId) return;
        openStoryComposer(meId, () => {
          if (rootEl) void loadAndRender(meId);
        });
        return;
      }

      const notifyBtn = target?.closest('[data-story-notify]') as HTMLElement | null;
      if (notifyBtn) {
        event.preventDefault();
        void requestStoryNotificationPermission().then(() => {
          if (rootEl) void loadAndRender(meId);
        });
        return;
      }
      const item = target?.closest('[data-story-user]') as HTMLElement | null;
      if (!item) return;
      const userId = item.dataset.storyUser;
      const selected = groups.find((candidate) => candidate.user.id === userId);
      if (!selected) return;
      void openStoryViewer(selected, {
        startIndex: selected.startIndex || 0,
        onClose: () => {
          if (rootEl) void loadAndRender(meId);
        },
      });
    });
  }
}
