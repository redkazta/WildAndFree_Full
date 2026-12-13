import { supabase } from './supabase';
import { renderRichContent, initGiphyFallback, renderEmbedUrl } from './linkify';
import { getRole } from './role';
import { postPublicPath } from './slug';
import { showToast } from './toast';
import { playReactionSound, playUiSound } from './reaction-sounds';
import { closeStarMarkup, ensureCloseStarStyles, getCloseFriendOwnerIds } from './close-friends';

let closeOwners = new Set<string>();
let closeOwnersReady = false;

async function ensureCloseOwners(viewerId?: string | null): Promise<Set<string>> {
  if (closeOwnersReady) return closeOwners;
  let uid = viewerId;
  if (uid === undefined) {
    const { data: { session } } = await supabase.auth.getSession();
    uid = session?.user?.id || null;
  }
  closeOwners = await getCloseFriendOwnerIds(uid);
  closeOwnersReady = true;
  ensureCloseStarStyles();
  return closeOwners;
}

const typeLabels: Record<string, { label: string; color: string }> = {
  announcement: { label: '📢 Anuncio', color: 'var(--primary)' },
  event: { label: '🎤 Evento', color: '#00bfff' },
  promotion: { label: '🏷️ Promo', color: '#ff6b6b' },
  general: { label: '📝 Noticia', color: '#888' },
};

// Reacciones tipo Facebook: emoticono, etiqueta y color.
export const REACTIONS: Record<string, { emoji: string; label: string; color: string }> = {
  like: { emoji: '👍', label: 'Me gusta', color: '#1877f2' },
  love: { emoji: '❤️', label: 'Me encanta', color: '#e0245e' },
  haha: { emoji: '😂', label: 'Me divierte', color: '#f7b928' },
  sad: { emoji: '😢', label: 'Me entristece', color: '#f7b928' },
  angry: { emoji: '😡', label: 'Me enoja', color: '#e0245e' },
};

export const REACTION_TYPES = Object.keys(REACTIONS);

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function reactionEmoji(id: string): string {
  return REACTIONS[id]?.emoji || '👍';
}

function reactionMeta(id: string): { emoji: string; label: string; color: string } {
  return REACTIONS[id] || REACTIONS.like;
}

function getTimeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'Ahora';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `Hace ${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `Hace ${days}d`;
  return date.toLocaleDateString('es-MX');
}

function authorLink(author: any, name: string): string {
  const slug = author.username || '';
  if (slug) {
    return `<a href="/artista/${slug}" class="author-name-link">${name}</a>`;
  }
  return `<span class="author-name-link">${name}</span>`;
}

// ─── SIDEBAR: ANNOUNCEMENTS ───
// ─── SHIMMER / SKELETON HELPERS ───
function newsSkeletonHtml(n = 4): string {
  return Array.from({ length: n }, () => `
    <div class="sk sk-news">
      <div class="sk-fill sk-avatar sk-avatar--sm"></div>
      <div class="sk-lines">
        <div class="sk-fill sk-line sk-line--news"></div>
        <div class="sk-fill sk-line sk-line--news-sm"></div>
      </div>
    </div>`).join('');
}

function reactionRowsSkeletonHtml(n = 5): string {
  return Array.from({ length: n }, () => `
    <div class="sk-reactions sk">
      <div class="sk-fill sk-avatar"></div>
      <div class="sk-lines">
        <div class="sk-fill sk-line sk-line--react-name"></div>
        <div class="sk-fill sk-line sk-line--react-meta"></div>
      </div>
      <div class="sk-fill sk-fill--pill"></div>
    </div>`).join('');
}

function feedSkeletonHtml(n = 3): string {
  return Array.from({ length: n }, () => `
    <div class="sk sk-feed">
      <div class="sk-feed-row">
        <div class="sk-fill sk-avatar"></div>
        <div class="sk-lines">
          <div class="sk-fill sk-line sk-line--name"></div>
          <div class="sk-fill sk-line sk-line--meta"></div>
        </div>
      </div>
      <div class="sk-fill sk-line sk-line--title"></div>
      <div class="sk-fill sk-line sk-line--lg"></div>
      <div class="sk-fill sk-line sk-line--md"></div>
      <div class="sk-fill sk-line sk-line--sm"></div>
      <div class="sk-fill sk-block"></div>
      <div class="sk-actions">
        <div class="sk-fill sk-chip"></div>
        <div class="sk-fill sk-chip"></div>
        <div class="sk-fill sk-chip sk-chip--w"></div>
        <div class="sk-spacer"></div>
        <div class="sk-fill sk-chip"></div>
      </div>
    </div>`).join('');
}

export async function loadNewsSidebar(): Promise<void> {
  const el = document.getElementById('news-list');
  const countEl = document.getElementById('news-count');
  if (!el) return;

  el.innerHTML = newsSkeletonHtml();

  try {
    await ensureCloseOwners();
    const { data: posts, error } = await supabase
      .from('crew_posts')
      .select('*, author:author_id(nombre, username, avatar_url)')
      .eq('status', 'published')
      .eq('post_type', 'announcement')
      .order('published_at', { ascending: false })
      .limit(6);

    if (error || !posts?.length) {
      el.innerHTML = '<p class="text-xs text-[var(--text-muted)] italic">Próximamente anuncios.</p>';
      return;
    }

    if (countEl) countEl.textContent = String(posts.length);

    el.innerHTML = posts.map((p: any) => {
      const author = (p as any).author || {};
      const initials = (author.nombre || author.username || 'WG').substring(0, 2).toUpperCase();
      const excerpt = String(renderRichContent(p.content || ''))
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 110);
      return `<a class="news-item group" href="${postPublicPath(p.id)}" data-news-id="${p.id}" aria-label="Ver detalle: ${String(p.title || 'Publicación').replace(/"/g, '&quot;')}">
        <span class="wg-star-host">
          <div class="news-item-avatar">${initials}</div>
          ${closeStarMarkup(closeOwners, p.author_id, '', 16)}
        </span>
        <span class="tw-news-copy">
          <span class="tw-news-title group-hover:text-[var(--primary)] transition-colors">${p.title || ''}</span>
          ${excerpt ? `<p class="tw-news-excerpt">${excerpt}</p>` : ''}
          <span class="tw-news-meta">
            <span class="author-name-link">${author.nombre || author.username || 'Crew'}</span>
            <span aria-hidden="true">·</span>
            <time>${new Date(p.published_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</time>
            ${p.image_url ? '<span aria-hidden="true">· 🖼️</span>' : ''}
          </span>
        </span>
      </a>`;
    }).join('');
  } catch (e) {
    el.innerHTML = '<p class="text-xs text-[var(--text-muted)] italic">Error.</p>';
  }
}

// ─── FEATURED ARTICLE ───
function showFeaturedArticle(post: any): void {
  const container = document.getElementById('featured-article');
  if (!container) return;

  const author = post.author || {};
  const typeInfo = typeLabels[post.post_type] || { label: '📝', color: '#888' };

  container.classList.remove('hidden');
  container.innerHTML = `
    <div class="featured-card bg-[var(--bg)] border-2 border-[var(--primary)] rounded-2xl overflow-hidden shadow-[0_0_40px_rgba(201,131,0,0.08)]">
      ${post.image_url ? `<div class="featured-embed">${renderEmbedUrl(post.image_url)}</div>` : ''}
      <div class="featured-body">
        <div class="flex items-start justify-between gap-4 mb-5">
          <div class="flex items-center gap-3">
            <span class="featured-badge" style="background:${typeInfo.color}20;color:${typeInfo.color}">${typeInfo.label}</span>
            <span class="text-[10px] text-[var(--text-muted)] font-mono">${new Date(post.published_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
          </div>
          <button class="featured-close" title="Cerrar">✕</button>
        </div>
        <h2 class="featured-title">${post.title || ''}</h2>
        <div class="featured-author-row">
          <span class="wg-star-host">
            <div class="featured-author-avatar">${(author.nombre || author.username || 'C').substring(0, 2).toUpperCase()}</div>
            ${closeStarMarkup(closeOwners, post.author_id, '', 20)}
          </span>
          <div>
            <a href="/artista/${author.username || ''}" class="author-name-link featured-author-name">${author.nombre || author.username || 'Wild Gvng Crew'}</a>
            <div class="featured-author-role">Staff</div>
          </div>
        </div>
        <div class="featured-divider"></div>
        <div class="featured-content">${renderRichContent(post.content || '')}</div>
      </div>
    </div>`;

  const closeBtn = container.querySelector('.featured-close');
  if (closeBtn) closeBtn.addEventListener('click', closeFeaturedArticle);

  container.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeFeaturedArticle(): void {
  const container = document.getElementById('featured-article');
  if (container) {
    container.classList.add('hidden');
    container.innerHTML = '';
  }
}

// ─── CREW FEED (paginado: 3 iniciales + scroll infinito por antigüedad) ───
let currentFilter = 'all';
const FEED_PAGE_SIZE = 3;
const FEED_NEXT_SIZE = 6;
let feedCursor: string | null = null;
let feedHasMore = false;
let feedLoading = false;
let feedObserver: IntersectionObserver | null = null;
let feedUserId: string | null = null;
let feedCanViewReactions = false;
let feedGeneration = 0;

async function fetchFeedPage(before: string | null, size: number): Promise<any[]> {
  let query = supabase
    .from('crew_posts')
    .select('*, author:author_id(nombre, username, avatar_url)')
    .eq('status', 'published')
    .order('published_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(size);
  if (currentFilter !== 'all') query = query.eq('post_type', currentFilter);
  if (before) query = query.lt('published_at', before);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function renderFeedPosts(posts: any[]): Promise<string> {
  const postIds = posts.map((p: any) => p.id);
  const [likesData, commentsData, repostsData] = await Promise.all([
    supabase.from('wall_likes').select('post_id, reaction_type').in('post_id', postIds),
    supabase.from('wall_comments').select('post_id', { count: 'exact' }).in('post_id', postIds).is('deleted_at', null),
    supabase.from('wall_reposts').select('post_id', { count: 'exact' }).in('post_id', postIds),
  ]);
  let myReactionByPost: Record<string, string> = {};
  let userReposts = new Set<string>();
  let userSaves = new Set<string>();
  if (feedUserId) {
    const [myLikes, myReposts, mySaves] = await Promise.all([
      supabase.from('wall_likes').select('post_id, reaction_type').in('post_id', postIds).eq('user_id', feedUserId),
      supabase.from('wall_reposts').select('post_id').in('post_id', postIds).eq('user_id', feedUserId),
      supabase.from('saved_posts').select('post_id', { count: 'exact' }).in('post_id', postIds).eq('user_id', feedUserId),
    ]);
    (myLikes.data || []).forEach((l: any) => { myReactionByPost[l.post_id] = l.reaction_type || 'like'; });
    (myReposts.data || []).forEach((r: any) => userReposts.add(r.post_id));
    (mySaves.data || []).forEach((s: any) => userSaves.add(s.post_id));
  }
  const reactionCounts: Record<string, Record<string, number>> = {};
  const commentCounts: Record<string, number> = {};
  const repostCounts: Record<string, number> = {};
  (likesData.data || []).forEach((l: any) => {
    if (!reactionCounts[l.post_id]) reactionCounts[l.post_id] = {};
    const t = l.reaction_type || 'like';
    reactionCounts[l.post_id][t] = (reactionCounts[l.post_id][t] || 0) + 1;
  });
  (commentsData.data || []).forEach((c: any) => { commentCounts[c.post_id] = (commentCounts[c.post_id] || 0) + 1; });
  (repostsData.data || []).forEach((r: any) => { repostCounts[r.post_id] = (repostCounts[r.post_id] || 0) + 1; });
  return posts.map((p: any) => renderCrewPost(p, {
    reactions: reactionCounts[p.id] || {},
    comments: commentCounts[p.id] || 0,
    reposts: repostCounts[p.id] || 0,
    totalReactions: Object.values(reactionCounts[p.id] || {}).reduce((a: number, b: any) => a + Number(b), 0),
    myReaction: myReactionByPost[p.id] || null,
    isReposted: userReposts.has(p.id),
    isSaved: userSaves.has(p.id),
    canViewReactions: feedCanViewReactions,
  })).join('');
}

function clearFeedEnd(container: HTMLElement): void {
  container.querySelector('[data-feed-end]')?.remove();
  if (feedObserver) { feedObserver.disconnect(); feedObserver = null; }
}

async function loadMoreFeedPosts(): Promise<void> {
  if (feedLoading || !feedHasMore || !feedCursor) return;
  const container = document.getElementById('posts-container');
  const list = container?.querySelector('.sk-content');
  if (!container || !list) return;
  const generation = feedGeneration;
  feedLoading = true;
  container.querySelector('[data-feed-sentinel]')?.classList.add('is-loading');
  try {
    const posts = await fetchFeedPage(feedCursor, FEED_NEXT_SIZE);
    if (generation !== feedGeneration) return;
    if (!posts.length) { feedHasMore = false; clearFeedEnd(container); return; }
    const html = await renderFeedPosts(posts);
    if (generation !== feedGeneration) return;
    feedCursor = posts[posts.length - 1].published_at;
    feedHasMore = posts.length === FEED_NEXT_SIZE;
    const frag = document.createElement('template');
    frag.innerHTML = html.trim();
    list.append(...Array.from(frag.content.children));
    initGiphyFallback();
    if (!feedHasMore) clearFeedEnd(container);
  } catch (e) {
    console.error('Feed (más) error:', e);
    feedHasMore = false;
  } finally {
    feedLoading = false;
    container.querySelector('[data-feed-sentinel]')?.classList.remove('is-loading');
  }
}

function observeFeedEnd(container: HTMLElement): void {
  if (feedObserver) { feedObserver.disconnect(); feedObserver = null; }
  if (!feedHasMore) return;
  const sentinel = container.querySelector('[data-feed-sentinel]');
  if (!sentinel) return;
  feedObserver = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) void loadMoreFeedPosts();
  }, { rootMargin: '600px 0px' });
  feedObserver.observe(sentinel);
}

export async function loadCrewFeed(filter = 'all', showSkeleton = true): Promise<void> {
  currentFilter = filter;
  const gen = ++feedGeneration;
  const container = document.getElementById('posts-container');
  if (!container) return;

  // Skeleton solo en la carga inicial; en refresh silencioso se mantiene el feed
  if (showSkeleton) container.innerHTML = feedSkeletonHtml();

  try {
    const { data: { session } } = await supabase.auth.getSession();
    feedUserId = session?.user?.id || null;
    await ensureCloseOwners(feedUserId);

    const posts = await fetchFeedPage(null, FEED_PAGE_SIZE);
    if (gen !== feedGeneration) return;

    if (!posts.length) {
      feedCursor = null;
      feedHasMore = false;
      container.innerHTML = `<p class="text-sm text-[var(--text-muted)] italic text-center py-12">${filter === 'all' ? 'No hay publicaciones del crew aún.' : 'No hay publicaciones con este filtro.'}</p>`;
      return;
    }

    initGiphyFallback();
    const { role } = await getRole();
    feedCanViewReactions = role === 'admin' || role === 'staff';

    const html = await renderFeedPosts(posts);
    if (gen !== feedGeneration) return;

    feedCursor = posts[posts.length - 1].published_at;
    feedHasMore = posts.length === FEED_PAGE_SIZE;

    container.innerHTML = `<div class="sk-content">${html}</div>` +
      (feedHasMore
        ? `<div class="tw-feed-sentinel-wrap"><div class="tw-feed-sentinel" data-feed-sentinel><span class="tw-feed-loading" aria-hidden="true"></span><span>Cargando más…</span></div></div>`
        : `<p class="tw-feed-end" data-feed-end>Ya viste todo por ahora.</p>`);

    attachHandlers(posts as any[]);
    observeFeedEnd(container);
  } catch (e) {
    if (gen !== feedGeneration) return;
    console.error('Feed error:', e);
    feedHasMore = false;
    if (showSkeleton) {
      container.innerHTML = `<div class="text-center py-12"><p class="text-sm text-[var(--text-muted)] italic">No se pudieron cargar las publicaciones.</p><button type="button" data-retry-feed class="mt-4 px-4 py-2 rounded-full bg-[var(--primary)] text-[var(--bg)] text-[10px] font-black uppercase tracking-wider">Reintentar</button></div>`;
      container.querySelector('[data-retry-feed]')?.addEventListener('click', () => { void loadCrewFeed(currentFilter, true); });
    }
  }
}

// Carga UNA publicación individual (página de detalle /the-wild-times/p/[id]).
// Reutiliza renderCrewPost e initFeedInteractions para que funcione igual que el feed.
export async function loadCrewPost(postId: string): Promise<void> {
  const container = document.getElementById('post-container');
  if (!container) return;
  container.innerHTML = feedSkeletonHtml(1);

  try {
    const { data: { session } } = await supabase.auth.getSession();
    await ensureCloseOwners(session?.user?.id);

    const { data: post, error } = await supabase
      .from('crew_posts')
      .select('*, author:author_id(nombre, username, avatar_url)')
      .eq('id', postId)
      .eq('status', 'published')
      .single();

    if (error || !post) {
      container.innerHTML = '<div class="text-center py-16"><p class="text-sm text-[var(--text-muted)] italic">No encontramos esa publicación.</p><a href="/the-wild-times" class="btn-link mt-4 inline-block">← Volver a The Wild Times</a></div>';
      return;
    }

    // Conteos del post individual
    const [likesData, commentsData, repostsData] = await Promise.all([
      supabase.from('wall_likes').select('post_id, reaction_type').eq('post_id', postId),
      supabase.from('wall_comments').select('post_id', { count: 'exact' }).eq('post_id', postId).is('deleted_at', null),
      supabase.from('wall_reposts').select('post_id', { count: 'exact' }).eq('post_id', postId),
    ]);

    let myReaction: string | null = null;
    let isReposted = false;
    let isSaved = false;
    if (session?.user?.id) {
      const { data: myLikes } = await supabase.from('wall_likes').select('reaction_type').eq('post_id', postId).eq('user_id', session.user.id).maybeSingle();
      const { data: myRepost } = await supabase.from('wall_reposts').select('post_id').eq('post_id', postId).eq('user_id', session.user.id).maybeSingle();
      const { data: mySave } = await supabase.from('saved_posts').select('post_id').eq('post_id', postId).eq('user_id', session.user.id).maybeSingle();
      myReaction = myLikes?.reaction_type || null;
      isReposted = !!myRepost;
      isSaved = !!mySave;
    }

    const reactions: Record<string, number> = {};
    (likesData.data || []).forEach((l: any) => {
      const t = l.reaction_type || 'like';
      reactions[t] = (reactions[t] || 0) + 1;
    });
    const comments = commentsData.count || 0;
    const reposts = repostsData.count || 0;
    const totalReactions = Object.values(reactions).reduce((a, b) => Number(a) + Number(b), 0);

    initGiphyFallback();
    const { role } = await getRole();
    const canViewReactions = role === 'admin' || role === 'staff';

    // Actualiza el título del documento/navegador
    const t = post.title || 'Publicación · The Wild Times';
    if (document.title) document.title = `${t} · The Wild Times`;

    container.innerHTML = `<div class="sk-content">` + renderCrewPost(post, {
      reactions,
      comments,
      reposts,
      totalReactions,
      myReaction,
      isReposted,
      isSaved,
      canViewReactions,
    }) + `</div>`;

    // Abrir comentarios por defecto + auto-cargar interacciones
    initFeedInteractions();
  } catch (e) {
    console.error('Post error:', e);
    container.innerHTML = '<p class="text-sm text-[var(--text-muted)] italic text-center py-12">Error al cargar la publicación.</p>';
  }
}

function renderCrewPost(p: any, meta: { reactions: Record<string, number>; comments: number; reposts: number; totalReactions: number; myReaction: string | null; isReposted: boolean; isSaved: boolean; canViewReactions: boolean }): string {
  const author = p.author || {};
  const avatar = author.avatar_url || '';
  const name = author.nombre || author.username || 'Crew';
  const initials = name.substring(0, 2).toUpperCase();
  const timeAgo = getTimeAgo(new Date(p.published_at));
  const typeInfo = typeLabels[p.post_type] || { label: '📝', color: '#888' };

  // Total de reacciones
  const reactions = meta.reactions || {};
  const totalReactions = Object.values(reactions).reduce((a, b) => a + b, 0);
  const myReactionMeta = meta.myReaction ? reactionMeta(meta.myReaction) : null;
  const isReacted = !!meta.myReaction;

  // Popover de reacciones (pestaña / hover)
  const reactionPicker = REACTION_TYPES.map((t) => {
    const r = REACTIONS[t];
    const count = reactions[t] || 0;
    return `<button class="reaction-option" data-reaction="${t}" data-post-id="${p.id}" title="${r.label}">
      <span class="reaction-option-emoji">${r.emoji}</span>
      ${count > 0 ? `<span class="reaction-option-count">${count}</span>` : ''}
    </button>`;
  }).join('');

  const albumImages: string[] = Array.isArray(p.image_urls) && p.image_urls.length > 0
    ? p.image_urls.filter((url: any) => typeof url === 'string' && url)
    : (p.image_url ? [p.image_url] : []);

  let imageHtml = '';
  if (albumImages.length === 1) {
    imageHtml = renderEmbedUrl(albumImages[0]);
  } else if (albumImages.length > 1) {
    imageHtml = `<div class="feed-album">
      <div class="feed-album-track">
        ${albumImages.map((url, index) => `<div class="feed-album-slide"><img src="${escapeAttr(url)}" alt="" loading="${index === 0 ? 'eager' : 'lazy'}" /></div>`).join('')}
      </div>
      <span class="feed-album-counter">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="7" y="3" width="14" height="14" rx="2"/><path d="M3 7v12a2 2 0 0 0 2 2h12"/></svg>
        <span class="feed-album-index">1</span>/${albumImages.length}
      </span>
    </div>`;
  }

  // URL pública única de la publicación
  const postUrl = postPublicPath(p.id);

  return `<article class="feed-card" data-post-id="${p.id}">
    <div class="feed-card-header">
      <div class="feed-card-author">
        <span class="wg-star-host">
          <div class="feed-card-avatar" style="${avatar ? `background-image:url('${avatar}')` : ''}">${avatar ? '' : initials}</div>
          ${closeStarMarkup(closeOwners, p.author_id, '', 18)}
        </span>
        <div>
          <a href="/artista/${author.username || ''}" class="author-name-link feed-card-name">${name}</a>
          <div class="feed-card-meta">
            <span class="feed-card-type" style="background:${typeInfo.color}15;color:${typeInfo.color}">${typeInfo.label}</span>
            <span>${timeAgo}</span>
          </div>
        </div>
      </div>
      ${p.title ? `<h3 class="feed-card-title">${p.title}</h3>` : ''}
    </div>
    <div class="feed-card-body">
      <p class="feed-card-text">${renderRichContent(p.content || '')}</p>
      ${imageHtml}
    </div>
    ${totalReactions > 0 ? `<div class="feed-card-reactions-summary" data-action="opinions" title="Ver quién reaccionó">
      <span class="reactions-pills">${REACTION_TYPES.map((t) => reactions[t] ? `<span class="reaction-pill">${reactionEmoji(t)}&nbsp;${reactions[t]}</span>` : '').join('')}</span>
    </div>` : ''}
    <div class="feed-card-actions">
      <div class="feed-actions-main">
        <div class="reaction-wrap">
          <button class="action-btn reaction-main-btn ${isReacted ? 'action-btn--active' : ''}" data-action="reaction-toggle" style="${myReactionMeta ? `color:${myReactionMeta.color}` : ''}" data-reaction-active="${meta.myReaction || ''}">
            <span class="reaction-btn-emoji" style="${myReactionMeta ? '' : 'display:none'}">${myReactionMeta ? myReactionMeta.emoji : ''}</span>
            <svg class="reaction-btn-neutral" style="${myReactionMeta ? 'display:none' : ''}" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M8 14.5s1.5 2 4 2 4-2 4-2"></path><line x1="9" y1="9" x2="9.01" y2="9"></line><line x1="15" y1="9" x2="15.01" y2="9"></line></svg>
            <span class="reaction-btn-label">${myReactionMeta ? myReactionMeta.label : 'Reaccionar'}</span>
            <span class="reaction-btn-count">${totalReactions > 0 ? totalReactions : ''}</span>
          </button>
          <div class="reaction-picker" data-post-id="${p.id}">${reactionPicker}</div>
        </div>
        <button class="action-btn" data-action="comment">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          <span>${meta.comments}</span>
        </button>
        <button class="action-btn ${meta.isReposted ? 'action-btn--active' : ''}" data-action="repost">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="${meta.isReposted ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.5"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
          <span>${meta.reposts}</span>
        </button>
        ${meta.canViewReactions ? `<button class="action-btn eye-btn" data-action="opinions" title="Reacciones · Comentarios · Reposts">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
          <span class="eye-stats">
            <span class="eye-stat eye-stat-reactions" title="Reacciones (${totalReactions} total)">
              <b class="eye-reactions-total">${totalReactions}</b>
              <span class="eye-pool">${REACTION_TYPES.filter((t) => reactions[t] > 0).map((t) => `<span class="eye-pool-emoji" data-reaction-type="${REACTIONS[t].label}">${reactionEmoji(t)}</span>`).join('')}</span>
            </span>
            <span class="eye-stat-sep">·</span>
            <span class="eye-stat eye-stat-comments" title="Comentarios">💬<b>${meta.comments}</b></span>
            <span class="eye-stat-sep">·</span>
            <span class="eye-stat eye-stat-reposts" title="Reposts">🔁<b>${meta.reposts}</b></span>
          </span>
        </button>` : ''}
      </div>
      <div class="feed-actions-extra">
        <div class="feed-share-wrap">
          <button type="button" class="action-btn action-btn--icononly" data-action="share" data-post-id="${p.id}" data-link="${postUrl}" aria-label="Compartir">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
            <span>Compartir</span>
          </button>
          <div class="share-menu" role="menu"></div>
        </div>
        <button type="button" class="action-btn action-btn--icononly ${meta.isSaved ? 'action-btn--active' : ''}" data-action="save" data-post-id="${p.id}" aria-label="${meta.isSaved ? 'Quitar de guardados' : 'Guardar'}" title="${meta.isSaved ? 'Quitar de guardados' : 'Guardar'}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="${meta.isSaved ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2.5"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
          <span>${meta.isSaved ? 'Guardado' : 'Guardar'}</span>
        </button>
        <button class="action-btn ml-auto action-btn--go" data-action="go-post" data-link="${postUrl}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M7 17L17 7"/><path d="M7 7h10v10"/></svg>
          <span>Ir a publicación</span>
        </button>
      </div>
    </div>
    <div class="comments-section hidden" data-post-id="${p.id}">
      <div class="comments-list"></div>
      <div class="comment-form-row">
        <input type="text" class="comment-input" placeholder="Escribe un comentario..." />
        <button class="comment-send">Enviar</button>
      </div>
    </div>
  </article>`;
}

let allPostsCache: any[] = [];

let delegateInit = false;

/**
 * Registra UN delegado global de clicks para las reacciones/acciones del feed.
 * Se llama una sola vez; funciona aunque el feed se re-renderice.
 */
export function initFeedInteractions(): void {
  if (delegateInit) return;
  delegateInit = true;
  document.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;

    // Opcion del menu de compartir
    const shareOpt = target.closest('[data-share]') as HTMLElement | null;
    if (shareOpt) {
      ev.stopPropagation();
      ev.preventDefault();
      runShareAction(shareOpt);
      return;
    }

    // Opcion de reaccion (emoji del picker)
    const opt = target.closest('.reaction-option') as HTMLElement | null;
    if (opt) {
      ev.stopPropagation();
      ev.preventDefault();
      // Dentro del gesto del usuario para que el navegador permita el audio
      playReactionSound(opt.dataset.reaction || 'like');
      handleReactionOption(opt);
      return;
    }

    // Botones de accion (.action-btn)
    const actionBtn = target.closest('.action-btn') as HTMLElement | null;
    if (actionBtn) {
      if (actionBtn.dataset.action === 'reaction-toggle') {
        const active = actionBtn.getAttribute('data-reaction-active') || '';
        if (active) playReactionSound('remove');
        else playUiSound('tap');
      }
      handleAction(actionBtn);
      return;
    }

    // Enviar comentario
    const sendBtn = target.closest('.comment-send') as HTMLElement | null;
    if (sendBtn) {
      handleCommentSend(sendBtn);
      return;
    }

    // Click fuera de reaction-wrap o share-wrap -> cerrar pickers/menus
    if (!target.closest('.reaction-wrap')) closeReactionPickers();
    if (!target.closest('.feed-share-wrap')) closeShareMenus();
  });

  // Al salir del area de reaccion se cierra el picker, aunque se haya
  // abierto con click (si no, se queda pegado en pantalla).
  document.addEventListener('scroll', (ev) => {
    const track = (ev.target as HTMLElement)?.closest?.('.feed-album-track') as HTMLElement | null;
    if (!track) return;
    const slides = track.querySelectorAll('.feed-album-slide');
    if (!slides.length) return;
    const index = Math.min(
      slides.length,
      Math.max(1, Math.round(track.scrollLeft / Math.max(1, track.clientWidth)) + 1)
    );
    const counter = track.parentElement?.querySelector('.feed-album-index');
    if (counter) counter.textContent = String(index);
  }, true);

  document.addEventListener('mouseout', (ev) => {
    const target = ev.target as HTMLElement | null;
    const wrap = target?.closest?.('.reaction-wrap') as HTMLElement | null;
    if (!wrap) return;
    const to = ev.relatedTarget as Node | null;
    if (to && wrap.contains(to)) return;
    const picker = wrap.querySelector('.reaction-picker') as HTMLElement | null;
    if (picker) picker.classList.remove('open');
  });
}

function attachHandlers(posts: any[]): void {
  allPostsCache = posts;
}

async function handleReactionOption(opt: HTMLElement): Promise<void> {
  const postId = opt.dataset.postId;
  const reactionType = opt.dataset.reaction || 'like';
  if (!postId) return;
  closeReactionPickers();
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) {
    showToast('Inicia sesión para interactuar', { action: { label: 'Iniciar sesión', href: '/login' } });
    return;
  }
  await setReaction(postId, session.user.id, reactionType);
}

async function setReaction(postId: string, userId: string, reactionType: string): Promise<void> {
  // Si el mismo usuario ya tiene ese tipo, toggle lo quita; si es otro tipo, lo cambia.
  const { data, error } = await supabase.rpc('toggle_reaction', {
    p_post_id: postId,
    p_user_id: userId,
    p_reaction_type: reactionType,
  });
  if (error || !data) return;

  const result = data as { active?: string | null; count?: number };
  applyReactionResult(postId, result.active || '', Number(result.count || 0));
}

// Actualiza la tarjeta en sitio (sin recargar el feed ni mostrar skeleton).
function applyReactionResult(postId: string, active: string, total: number): void {
  const card = document.querySelector(`.feed-card[data-post-id="${postId}"]`) as HTMLElement | null;
  if (!card) return;
  const mainBtn = card.querySelector('[data-action="reaction-toggle"]') as HTMLElement | null;
  if (!mainBtn) return;

  const prev = mainBtn.getAttribute('data-reaction-active') || '';
  const meta = active ? reactionMeta(active) : null;

  mainBtn.setAttribute('data-reaction-active', active);
  mainBtn.classList.toggle('action-btn--active', Boolean(active));
  mainBtn.style.color = meta ? meta.color : '';

  let emojiEl = mainBtn.querySelector('.reaction-btn-emoji') as HTMLElement | null;
  const neutralEl = mainBtn.querySelector('.reaction-btn-neutral') as HTMLElement | null;
  if (emojiEl) {
    if (meta) {
      emojiEl.textContent = meta.emoji;
      emojiEl.style.display = '';
    } else {
      emojiEl.textContent = '';
      emojiEl.style.display = 'none';
    }
  }
  if (neutralEl) neutralEl.style.display = meta ? 'none' : '';
  const labelEl = mainBtn.querySelector('.reaction-btn-label');
  if (labelEl) labelEl.textContent = meta ? meta.label : 'Reaccionar';
  const countEl = mainBtn.querySelector('.reaction-btn-count');
  if (countEl) countEl.textContent = total > 0 ? String(total) : '';

  // Contadores por tipo dentro del picker
  const bump = (type: string, delta: number): void => {
    if (!type) return;
    const opt = card.querySelector(`.reaction-option[data-reaction="${type}"]`) as HTMLElement | null;
    if (!opt) return;
    let optCount = opt.querySelector('.reaction-option-count') as HTMLElement | null;
    const current = optCount ? parseInt(optCount.textContent || '0', 10) || 0 : 0;
    const next = Math.max(0, current + delta);
    if (next === 0) {
      if (optCount) optCount.remove();
      return;
    }
    if (!optCount) {
      optCount = document.createElement('span');
      optCount.className = 'reaction-option-count';
      opt.appendChild(optCount);
    }
    optCount.textContent = String(next);
  };

  if (active) {
    if (prev && prev !== active) bump(prev, -1);
    bump(active, 1);
  } else if (prev) {
    bump(prev, -1);
  }

  syncEyeStats(card);
}

function closeReactionPickers(): void {
  document.querySelectorAll('.reaction-picker').forEach((p) => (p as HTMLElement).classList.remove('open'));
}

async function handleAction(btnLike: HTMLElement | Event): Promise<void> {
  const btn = (btnLike instanceof Event ? btnLike.currentTarget : btnLike) as HTMLElement;
  const postEl = btn.closest('.feed-card') as HTMLElement;
  const postId = postEl?.dataset.postId;
  const action = btn.dataset.action;
  if (!postId || !action) return;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) {
    showToast('Inicia sesión para interactuar', { action: { label: 'Iniciar sesión', href: '/login' } });
    return;
  }

  if (action === 'reaction-toggle') {
    const wrap = btn.closest('.reaction-wrap');
    const picker = wrap?.querySelector('.reaction-picker');
    const active = btn.getAttribute('data-reaction-active') || '';
    if (picker) {
      const wasOpen = picker.classList.contains('open');
      // Cerrar cualquier otro picker abierto
      closeReactionPickers();
      if (!wasOpen && !active) {
        // Sin reaccion activa -> abrir el picker para elegir
        picker.classList.add('open');
      } else if (wasOpen) {
        // Ya estaba abierto (por click) -> cerrarlo sin reaccionar
      } else if (active) {
        // Tiene reaccion activa y el picker no estaba abierto -> quitarla
        await setReaction(postId, session.user.id, active);
      }
    }
  } else if (action === 'repost') {
    const { data: reposted } = await supabase.rpc('toggle_repost', { p_post_id: postId, p_user_id: session.user.id });
    const countEl = btn.querySelector('span');
    const c = parseInt(countEl?.textContent || '0');
    btn.classList.toggle('action-btn--active', !!reposted);
    btn.querySelector('svg')?.setAttribute('fill', reposted ? 'currentColor' : 'none');
    if (countEl) countEl.textContent = String(reposted ? c + 1 : Math.max(0, c - 1));
    playUiSound(reposted ? 'pop' : 'toggle');
    syncEyeStats(postEl);
  } else if (action === 'comment') {
    const section = postEl.querySelector('.comments-section');
    if (section) {
      (section as HTMLElement).classList.toggle('hidden');
      if (!(section as HTMLElement).classList.contains('hidden')) loadPostComments(postId, section as HTMLElement);
    }
  } else if (action === 'opinions') {
    const postTitle = postEl.querySelector('.feed-card-title')?.textContent || 'Publicación';
    await openReactionsDialog(postId, postTitle);
  } else if (action === 'save') {
    const { data: existing } = await supabase
      .from('saved_posts')
      .select('post_id')
      .eq('user_id', session.user.id)
      .eq('post_id', postId)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from('saved_posts')
        .delete()
        .eq('user_id', session.user.id)
        .eq('post_id', postId);
      if (error) {
        showToast('No se pudo quitar de guardados.', { type: 'error' });
        return;
      }
    } else {
      const { error } = await supabase
        .from('saved_posts')
        .insert({ user_id: session.user.id, post_id: postId });
      if (error) {
        showToast('No se pudo guardar la publicación.', { type: 'error' });
        return;
      }
    }

    const nowSaved = !existing;
    btn.classList.toggle('action-btn--active', nowSaved);
    btn.querySelector('svg')?.setAttribute('fill', nowSaved ? 'currentColor' : 'none');
    const label = btn.querySelector('span');
    if (label) label.textContent = nowSaved ? 'Guardado' : 'Guardar';
    playUiSound(nowSaved ? 'pop' : 'toggle');
  } else if (action === 'go-post') {
    window.location.href = btn.dataset.link || postPublicPath(postId);
  } else if (action === 'share') {
    const link = btn.dataset.link || postPublicPath(postId);
    const url = new URL(link, window.location.origin).href;
    await copyShareLink(btn, url);
  }
}

// ── COMPARTIR: solo copiar enlace ──
function closeShareMenus(): void {
  document.querySelectorAll('.feed-share-wrap.open').forEach((w) => (w as HTMLElement).classList.remove('open'));
}

async function copyShareLink(btn: HTMLElement, url: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    showToast('No se pudo copiar el enlace', { type: 'error' });
    return;
  }

  playUiSound('success');

  const label = btn.querySelector('span');
  if (label) {
    const original = label.textContent || 'Compartir';
    label.textContent = '¡Copiado! ✓';
    window.setTimeout(() => {
      label.textContent = original;
    }, 1600);
  }

  showToast('Enlace copiado');
}

async function runShareAction(opt: HTMLElement): Promise<void> {
  const kind = opt.dataset.share || 'copy';
  const url = opt.dataset.shareUrl || '';
  const title = opt.dataset.shareTitle || 'The Wild Times — publicación';
  const btn = opt.closest('.feed-share-wrap')?.querySelector('[data-action="share"]') as HTMLElement | null;

  if (kind === 'copy') {
    try { await navigator.clipboard.writeText(url); } catch { /* fallback */ }
    playUiSound('success');
    if (btn) {
      const label = btn.querySelector('span');
      const orig = label?.textContent || '';
      if (label) label.textContent = '¡Copiado! ✓';
      closeShareMenus();
      setTimeout(() => { if (label) label.textContent = orig; }, 1500);
    } else {
      closeShareMenus();
    }
    return;
  }

  const urls: Record<string, string> = {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(title + ' ' + url)}`,
    x: `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`,
  };
  if (urls[kind]) window.open(urls[kind], '_blank', 'noopener,noreferrer,width=600,height=500');
  closeShareMenus();
}

async function loadPostComments(postId: string, section: HTMLElement): Promise<void> {
  const list = section.querySelector('.comments-list');
  if (!list) return;
  try {
    const { data: comments } = await supabase.rpc('get_post_comments', { p_post_id: postId });
    if (!comments?.length) {
      list.innerHTML = '<p class="text-[10px] text-[var(--text-muted)] italic">Sin comentarios aún.</p>';
      return;
    }
    await ensureCloseOwners();
    list.innerHTML = comments.map((c: any) => {
      const avatar = c.avatar_url || '';
      const name = c.nombre || c.username || 'Anónimo';
      const initials = name.substring(0, 2).toUpperCase();
      const href = c.username ? `/artista/${encodeURIComponent(c.username)}` : '';
      const nameHtml = href ? `<a class="comment-author-link" href="${href}">${name}</a>` : name;
      return `<div class="comment-item">
        <span class="wg-star-host">
          <div class="comment-avatar" style="${avatar ? `background-image:url('${avatar}')` : ''}">${avatar ? '' : initials}</div>
          ${closeStarMarkup(closeOwners, c.user_id, '', 16)}
        </span>
        <div>
          <div class="comment-author">${nameHtml} <span class="comment-time">${getTimeAgo(new Date(c.created_at))}</span></div>
          <div class="comment-text">${c.content}</div>
        </div>
      </div>`;
    }).join('');
  } catch (e) {
    list.innerHTML = '<p class="text-[10px] text-[var(--text-muted)] italic">Error.</p>';
  }
}

async function handleCommentSend(btn: HTMLElement): Promise<void> {
  const section = btn.closest('.comments-section') as HTMLElement;
  const input = section?.querySelector('.comment-input') as HTMLInputElement;
  const postId = section?.dataset.postId;
  if (!input || !postId || !input.value.trim()) return;

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.user) {
    showToast('Inicia sesión para comentar', { action: { label: 'Iniciar sesión', href: '/login' } });
    return;
  }

  await supabase.from('wall_comments').insert({
    post_id: postId, user_id: session.user.id, content: input.value.trim()
  });
  playUiSound('message');
  input.value = '';
  loadPostComments(postId, section);
  const commentBtn = section.closest('.feed-card')?.querySelector('[data-action="comment"] span');
  if (commentBtn) commentBtn.textContent = String(parseInt(commentBtn.textContent || '0') + 1);
  syncEyeStats(section.closest('.feed-card') as Element);
}

// Mantiene el ojito sincronizado con los contadores de la tarjeta
// (reacciones · comentarios · reposts) tras acciones en línea.
function syncEyeStats(postEl: Element): void {
  const eye = postEl.querySelector('[data-action="opinions"] .eye-stats');
  if (!eye) return;
  const read = (sel: string): string => {
    const el = postEl.querySelector(sel);
    return el?.textContent?.trim() || '0';
  };
  const reactionsEl = eye.querySelector('.eye-stat-reactions');
  const reactionsTotal = eye.querySelector('.eye-reactions-total');
  const commentsEl = eye.querySelector('.eye-stat-comments b');
  const repostsEl = eye.querySelector('.eye-stat-reposts b');
  const total = read('[data-action="reaction-toggle"] .reaction-btn-count');
  if (reactionsEl) (reactionsEl as HTMLElement).title = `Reacciones (${total} total)`;
  if (reactionsTotal) reactionsTotal.textContent = total;
  if (commentsEl) commentsEl.textContent = read('[data-action="comment"] span');
  if (repostsEl) repostsEl.textContent = read('[data-action="repost"] span');
}

// ─── FILTERS ───
export function initFilters(): void {
  const filters = document.getElementById('feed-filters');
  if (!filters || filters.dataset.filtersBound === '1') return;
  filters.dataset.filtersBound = '1';
  filters.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('.filter-btn') as HTMLElement;
    if (!btn) return;
    document.querySelectorAll('.filter-btn').forEach(b => {
      b.classList.remove('active', 'bg-[var(--primary)]', 'text-[var(--bg)]');
      b.classList.add('text-[var(--text-secondary)]', 'border-[var(--border)]');
    });
    btn.classList.add('active', 'bg-[var(--primary)]', 'text-[var(--bg)]');
    btn.classList.remove('text-[var(--text-secondary)]', 'border-[var(--border)]');
    loadCrewFeed(btn.getAttribute('data-filter') || 'all');
  });
}

// ─── REALTIME: actualiza el feed sin recargar ───
let realtimeInit = false;

export function initRealtime(): void {
  if (realtimeInit) return;
  realtimeInit = true;

  try {
    const channel = supabase
      .channel('crew-posts-feed')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'crew_posts' }, () => refreshFeed())
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'crew_posts' }, () => refreshFeed())
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'crew_posts' }, () => refreshFeed())
      .subscribe();

    // Guardar el canal para poder limpiarlo si hace falta
    (window as any).__crewFeedChannel = channel;
  } catch (e) {
    console.warn('Realtime no disponible:', e);
  }
}

// Debounce para no spamear requests si llegan varios cambios seguidos
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
function refreshFeed(): void {
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    loadCrewFeed(currentFilter, false);
    loadNewsSidebar();
  }, 400);
}

// ─── DIALOG DE REACCIONES (ojito, admin/staff) ───
let reactionDialog: HTMLDialogElement | null = null;

function ensureReactionDialog(): HTMLDialogElement {
  if (reactionDialog && document.body.contains(reactionDialog)) return reactionDialog;
  reactionDialog = document.createElement('dialog');
  reactionDialog.className = 'reactions-dialog';
  reactionDialog.innerHTML = `
    <div class="reactions-dialog-inner">
      <!-- CABECERA -->
      <div class="reactions-dialog-head">
        <div class="reactions-dialog-heading">
          <h3 class="reactions-dialog-title">Reacciones</h3>
          <span class="reactions-dialog-sub">Actividad de esta publicación</span>
        </div>
        <button class="reactions-dialog-close" data-close title="Cerrar">✕</button>
      </div>

      <!-- PESTAÑAS -->
      <div class="reactions-tabs" role="tablist">
        <button class="reactions-tab active" data-reaction-tab="likes"><span class="tab-emoji">👍</span><span>Reacciones</span><span class="tab-count" data-tab-count="likes">0</span></button>
        <button class="reactions-tab" data-reaction-tab="comments"><span class="tab-emoji">💬</span><span>Comentarios</span><span class="tab-count" data-tab-count="comments">0</span></button>
        <button class="reactions-tab" data-reaction-tab="reposts"><span class="tab-emoji">🔁</span><span>Reposts</span><span class="tab-count" data-tab-count="reposts">0</span></button>
      </div>

      <!-- FILTRO POR TIPO DE REACCION -->
      <div class="reactions-type-bar" id="reactions-type-bar">
        <span class="reactions-type-label">Filtrar</span>
        <button class="reaction-type-filter active" data-filter-type=""><span class="f-emoji">✦</span>Todos</button>
        ${REACTION_TYPES.map((t) => `<button class="reaction-type-filter" data-filter-type="${t}" title="${REACTIONS[t]?.label || t}"><span class="f-emoji">${reactionEmoji(t)}</span>${REACTIONS[t]?.label || t}</button>`).join('')}
      </div>

      <!-- LISTA -->
      <div class="reactions-body">
        ${reactionRowsSkeletonHtml()}
      </div>
    </div>
  `;
  document.body.appendChild(reactionDialog);
  reactionDialog.querySelector('.reactions-dialog-close')?.addEventListener('click', () => reactionDialog!.close());
  reactionDialog.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement;
    if (target === reactionDialog) reactionDialog!.close();
  });
  reactionDialog.querySelectorAll('.reactions-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      reactionDialog!.querySelectorAll('.reactions-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      const type = (tab as HTMLElement).dataset.reactionTab;
      if (type) loadReactionTab(type as 'likes' | 'comments' | 'reposts');
    });
  });
  reactionDialog.querySelectorAll('.reaction-type-filter').forEach((f) => {
    f.addEventListener('click', () => {
      reactionDialog!.querySelectorAll('.reaction-type-filter').forEach((x) => x.classList.remove('active'));
      f.classList.add('active');
      currentFilterType = ((f as HTMLElement).dataset.filterType || '') as ReactionFilter;
      loadReactionTab((reactionDialog!.querySelector('.reactions-tab.active') as HTMLElement).dataset.reactionTab as 'likes' | 'comments' | 'reposts');
    });
  });
  return reactionDialog;
}

type ReactionFilter = '' | 'like' | 'love' | 'haha' | 'sad' | 'angry';
let currentFilterType: ReactionFilter = '';
let currentReactionPostId = '';

async function openReactionsDialog(postId: string, title: string): Promise<void> {
  const dialog = ensureReactionDialog();
  dialog.querySelector('.reactions-dialog-title')!.textContent = `Reacciones · ${title}`;
  (dialog.querySelector('.reactions-tab.active') as HTMLElement).classList.remove('active');
  (dialog.querySelector('[data-reaction-tab="likes"]') as HTMLElement).classList.add('active');
  currentFilterType = '';
  (dialog.querySelectorAll('.reaction-type-filter')).forEach((f) => f.classList.toggle('active', (f as HTMLElement).dataset.filterType === ''));
  currentReactionPostId = postId;
  syncDialogTabCounts(postId);
  await loadReactionTab('likes');
  if (!dialog.open) dialog.showModal();
}

// Sincroniza los contadores de las pestañas del diálogo con los badges de la tarjeta.
function syncDialogTabCounts(postId: string): void {
  const card = document.querySelector(`.feed-card[data-post-id="${postId}"]`);
  if (!card) return;
  const read = (sel: string): string => {
    const el = card.querySelector(sel);
    return el?.textContent?.trim() || '0';
  };
  const set = (key: string, val: string) => {
    const el = document.querySelector(`.reactions-dialog [data-tab-count="${key}"]`);
    if (el) el.textContent = val;
  };
  set('likes', read('[data-action="reaction-toggle"] .reaction-btn-count'));
  set('comments', read('[data-action="comment"] span'));
  set('reposts', read('[data-action="repost"] span'));
}

function userRowHtml(u: any, extra: string): string {
  const avatar = u.avatar_url || '';
  const name = u.nombre || u.username || 'Anónimo';
  const initials = name.substring(0, 2).toUpperCase();
  const reactEmoji = u.reaction_type ? reactionEmoji(u.reaction_type) : '';
  const reactColor = u.reaction_type ? (reactionMeta(u.reaction_type).color || '') : '';
  return `<div class="reaction-user">
    <span class="wg-star-host">
      <div class="reaction-user-avatar" style="${avatar ? `background-image:url('${avatar}')` : ''}">${avatar ? '' : initials}</div>
      ${closeStarMarkup(closeOwners, u.user_id || u.id, '', 18)}
    </span>
    ${reactEmoji ? `<span class="reaction-row-emoji" style="${reactColor ? `color:${reactColor}` : ''}">${reactEmoji}</span>` : ''}
    <div class="reaction-user-info">
      ${u.username
        ? `<a href="/artista/${u.username}" class="reaction-user-name">${name}<span class="reaction-row-arrow">↗</span></a>`
        : `<span class="reaction-user-name">${name}</span>`}
      <span class="reaction-user-meta">${extra}</span>
    </div>
  </div>`;
}

async function loadReactionTab(type: 'likes' | 'comments' | 'reposts'): Promise<void> {
  const dialog = ensureReactionDialog();
  const body = dialog.querySelector('.reactions-body') as HTMLElement;
  if (!body) return;
  body.innerHTML = reactionRowsSkeletonHtml();
  const typeBar = dialog.querySelector('#reactions-type-bar') as HTMLElement;
  if (typeBar) typeBar.style.display = type === 'likes' ? 'flex' : 'none';

  try {
    await ensureCloseOwners();
    if (type === 'comments') {
      const { data } = await supabase.rpc('get_post_comments', { p_post_id: currentReactionPostId });
      body.innerHTML = (data && data.length)
        ? (data as any[]).map((c) => userRowHtml(c, `comentó · ${getTimeAgo(new Date(c.created_at))}`) + `<div class="reaction-comment">${c.content}</div>`).join('')
        : '<p class="reactions-empty">Sin comentarios.</p>';
    } else if (type === 'reposts') {
      const { data } = await supabase.rpc('get_post_reposts', { p_post_id: currentReactionPostId });
      body.innerHTML = (data && data.length)
        ? (data as any[]).map((u) => userRowHtml(u, `recompartió · ${getTimeAgo(new Date(u.created_at))}`)).join('')
        : '<p class="reactions-empty">Sin reposts.</p>';
    } else {
      // Reacciones con filtro por tipo
      const { data } = await supabase.rpc('get_post_likes', { p_post_id: currentReactionPostId, p_reaction_type: currentFilterType || null });
      body.innerHTML = (data && data.length)
        ? (data as any[]).map((u) => userRowHtml(u, `reaccionó · ${getTimeAgo(new Date(u.created_at))}`)).join('')
        : '<p class="reactions-empty">Sin reacciones de este tipo.</p>';
    }
  } catch (e) {
    body.innerHTML = '<p class="reactions-empty">Error al cargar.</p>';
  }
}
