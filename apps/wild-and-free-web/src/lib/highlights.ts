// Historias destacadas (tipo Instagram) para /perfil y /artista/[username].
// Uso: await initHighlights('highlights-row', userId)

import { supabase } from './supabase';
import { showToast } from './toast';
import { playUiSound } from './reaction-sounds';
import { openStoryComposer, type StoryRecord } from './story-composer';
import { openStoryViewer, type StoryUser } from './story-viewer';
import { getSeenStoryIdsLocal, getSeenHighlightIdsLocal, markHighlightSeenLocal } from './story-seen';

type Story = {
  id: string;
  user_id: string;
  media_url: string | null;
  caption?: string | null;
  text_content?: string | null;
  background?: string | null;
  expires_at?: string | null;
  created_at: string;
};

type Highlight = {
  id: string;
  user_id: string;
  title: string;
  cover_url: string | null;
};

const STYLE_ID = 'wg-hl-style';

let container: HTMLElement | null = null;
let targetUserId = '';
let isOwner = false;
let pendingTitle = '';
let modalRefs: Record<string, HTMLElement> | null = null;
let viewerStories: Story[] = [];
let viewerIndex = 0;
let avatarEl: HTMLElement | null = null;
let activeStories: Story[] = [];
let ownerProfile: StoryUser | null = null;
let viewerId: string | null = null;
let activeStoriesSeen = false;
let seenHighlightIds = new Set<string>();
let highlightViewsReady = true;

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
.wg-highlights { margin: 18px 0 6px; }
.wg-hl-row {
  display: flex; gap: 18px; padding: 4px 2px 10px;
  overflow-x: auto; scrollbar-width: none; justify-content: safe center;
}
.wg-hl-row::-webkit-scrollbar { display: none; }
.wg-hl-item {
  flex: 0 0 auto; width: 84px; display: flex; flex-direction: column;
  align-items: center; gap: 8px; padding: 0; border: none; background: none;
  color: inherit; font: inherit; cursor: pointer;
}
.wg-hl-item--sk { pointer-events: none; }
.wg-hl-skel {
  background: linear-gradient(90deg, rgba(255,255,255,0.05) 20%, rgba(255,255,255,0.18) 50%, rgba(255,255,255,0.05) 80%);
  background-size: 220% 100%;
  animation: wg-hl-shimmer 1.2s linear infinite;
}
.wg-hl-skel-label {
  width: 58px; height: 9px; border-radius: 6px;
  background: linear-gradient(90deg, rgba(255,255,255,0.05) 20%, rgba(255,255,255,0.16) 50%, rgba(255,255,255,0.05) 80%);
  background-size: 220% 100%;
  animation: wg-hl-shimmer 1.2s linear infinite;
}
@keyframes wg-hl-shimmer { 0% { background-position: 140% 0; } 100% { background-position: -140% 0; } }
.wg-hl-ring {
  width: 76px; height: 76px; border-radius: 50%; padding: 3px;
  background: linear-gradient(135deg, var(--primary, #C98300), var(--secondary, #8A0303));
  display: flex; align-items: center; justify-content: center;
}
.wg-hl-ring img {
  width: 100%; height: 100%; border-radius: 50%; object-fit: cover;
  border: 3px solid var(--bg, #000); display: block;
}
.wg-hl-ring--seen { background: rgba(255, 255, 255, 0.7); }
[data-theme="light"] .wg-hl-ring--seen { background: rgba(0, 0, 0, 0.3); }
.wg-hl-ring--seen img, .wg-hl-ring--seen .wg-hl-placeholder { opacity: 0.82; }
.wg-hl-placeholder {
  width: 100%; height: 100%; border-radius: 50%; border: 3px solid var(--bg, #000);
  background: var(--bg-card, #111); display: flex; align-items: center; justify-content: center;
  font-size: 20px; color: var(--text-muted, #888);
}
.wg-hl-new .wg-hl-ring {
  background: transparent; border: 2px dashed var(--border-muted, rgba(255,255,255,.25));
  font-size: 32px; font-weight: 300; color: var(--text-muted, #888);
}
.wg-hl-camera { font-size: 28px; }
.wg-hl-label {
  max-width: 84px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .06em;
  color: var(--text-muted, #888);
}
.wg-hl-modal[hidden], .wg-hl-viewer[hidden] { display: none; }
.wg-hl-modal { position: fixed; inset: 0; z-index: 9998; display: flex; align-items: center; justify-content: center; padding: 16px; }
.wg-hl-backdrop { position: absolute; inset: 0; background: rgba(0,0,0,.78); backdrop-filter: blur(6px); }
.wg-hl-dialog {
  position: relative; width: min(460px, 100%); border-radius: 18px; overflow: hidden;
  background: var(--surface-solid-elev, #111); border: 1px solid var(--border-muted, rgba(255,255,255,.15));
  box-shadow: 0 30px 90px rgba(0,0,0,.6);
}
.wg-hl-head { position: relative; display: flex; align-items: center; justify-content: center; padding: 16px; border-bottom: 1px solid var(--border-faint, rgba(255,255,255,.06)); }
.wg-hl-head h3 { margin: 0; font-size: 15px; font-weight: 900; }
.wg-hl-x { position: absolute; left: 10px; top: 50%; transform: translateY(-50%); padding: 6px 10px; border: none; background: none; color: var(--text, #fff); font-size: 20px; cursor: pointer; }
.wg-hl-body { padding: 18px; }
.wg-hl-input { width: 100%; padding: 12px 14px; border-radius: 10px; border: 1px solid var(--border-muted, rgba(255,255,255,.15)); background: var(--bg-card, #111); color: var(--text, #fff); font: inherit; font-size: 14px; outline: none; }
.wg-hl-input:focus { border-color: var(--primary, #C98300); }
.wg-hl-primary { width: 100%; margin-top: 14px; padding: 12px; border: none; border-radius: 10px; background: var(--primary, #C98300); color: #000; font-weight: 900; font-size: 13px; letter-spacing: .08em; text-transform: uppercase; cursor: pointer; }
.wg-hl-primary:disabled { opacity: .4; cursor: not-allowed; }
.wg-hl-secondary { padding: 7px 10px; border-radius: 8px; border: 1px solid var(--primary, #C98300); background: transparent; color: var(--primary, #C98300); font-weight: 900; font-size: 10px; letter-spacing: .06em; text-transform: uppercase; cursor: pointer; }
.wg-hl-picker-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; font-size: 11px; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--text-muted, #888); }
.wg-hl-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; max-height: 320px; overflow-y: auto; }
.wg-hl-thumb { position: relative; aspect-ratio: 1; padding: 0; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-faint, rgba(255,255,255,.06)); background: var(--bg-card, #111); cursor: pointer; }
.wg-hl-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.wg-hl-thumb-text {
  width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
  padding: 10px; text-align: center; font-size: 10px; font-weight: 800; line-height: 1.25;
  color: #fff; text-shadow: 0 1px 4px rgba(0,0,0,.5);
}
.wg-hl-thumb:hover { border-color: var(--primary, #C98300); }
.wg-hl-empty { grid-column: 1 / -1; padding: 22px 10px; text-align: center; font-size: 12px; font-style: italic; color: var(--text-muted, #888); }
.wg-hl-viewer { position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.93); }
.wg-hl-viewer-stage { position: relative; width: min(420px, 92vw); aspect-ratio: 9 / 16; max-height: 88vh;
  border-radius: 14px; overflow: hidden; background: #000; cursor: pointer; }
.wg-hl-viewer-stage img { width: 100%; height: 100%; object-fit: cover; display: block; }
.wg-hl-viewer-text { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
  padding: 26px; text-align: center; font-size: 24px; font-weight: 800; line-height: 1.35;
  color: #fff; white-space: pre-wrap; overflow-wrap: anywhere; }
.wg-hl-viewer-caption { position: absolute; left: 12px; right: 12px; bottom: 14px;
  padding: 8px 12px; border-radius: 10px; background: rgba(0,0,0,.55); font-size: 13px; color: #fff; }
.wg-hl-viewer-date { position: absolute; top: 32px; left: 12px;
  padding: 3px 8px; border-radius: 999px; background: rgba(0,0,0,.45);
  font-size: 10px; font-weight: 700; color: rgba(255,255,255,.9); letter-spacing: .04em; }
.wg-hl-viewer-progress { position: absolute; top: 10px; left: 10px; right: 10px; display: flex; gap: 4px; z-index: 2; }
.wg-hl-viewer-progress span { flex: 1; height: 2px; border-radius: 2px; background: rgba(255,255,255,.3); }
.wg-hl-viewer-progress span.active { background: #fff; }
.wg-hl-viewer-x { position: absolute; top: 16px; right: 16px; border: none; background: none; color: #fff; font-size: 28px; cursor: pointer; z-index: 3; }
.ig-avatar-wrap--story {
  cursor: pointer;
}
.ig-avatar-wrap--story::before {
  content: ''; position: absolute; inset: -5px; border-radius: 50%;
  background: linear-gradient(135deg, #FF5C5C 0%, #FFD166 100%);
  z-index: 0;
}
.ig-avatar-wrap--story .ig-avatar {
  position: relative; z-index: 1;
  border-color: var(--bg);
  box-shadow: none;
}
.ig-avatar-wrap--story.ig-avatar-wrap--story-close::before {
  background: #E0F2FE !important;
  inset: -15px !important;
  box-shadow: 0 0 0 1px rgba(125, 211, 252, 0.55);
}
.ig-avatar-wrap--story.ig-avatar-wrap--story-seen::before {
  background: rgba(255, 255, 255, 0.7);
}
.ig-avatar-wrap--story.ig-avatar-wrap--story-close.ig-avatar-wrap--story-seen::before {
  background: #E0F2FE !important;
  opacity: 0.8;
}
[data-theme="light"] .ig-avatar-wrap--story.ig-avatar-wrap--story-seen::before {
  background: rgba(0, 0, 0, 0.3);
}
[data-theme="light"] .ig-avatar-wrap--story.ig-avatar-wrap--story-close.ig-avatar-wrap--story-seen::before {
  background: #E0F2FE;
}
@media (max-width: 768px) {
  .ig-avatar-wrap--story::before { inset: -3px; }
  .ig-avatar-wrap--story.ig-avatar-wrap--story-close::before { inset: -9px !important; }
}
@media (max-width: 600px) {
  .wg-hl-viewer-stage { width: 100vw; height: 100dvh; max-height: none; border-radius: 0; }
  .wg-hl-viewer-text { font-size: 20px; padding: 20px; }
  .wg-hl-viewer-x { top: 12px; right: 12px; }
  .wg-hl-viewer-date { top: 28px; }
}
@media (max-width: 600px) {
  .wg-highlights { margin: 14px 0 4px; }
  .wg-hl-row { gap: 14px; }
  .wg-hl-item { width: 72px; }
  .wg-hl-ring { width: 64px; height: 64px; }
  .wg-hl-label { max-width: 72px; font-size: 9px; }
  .wg-hl-body { padding: 14px; }
  .wg-hl-head h3 { font-size: 13px; }
}
`;
  document.head.appendChild(style);
}

function ensureModal(): Record<string, HTMLElement> {
  if (modalRefs && document.body.contains(modalRefs.modal)) return modalRefs;
  modalRefs = null;

  const modal = document.createElement('div');
  modal.className = 'wg-hl-modal';
  modal.hidden = true;
  modal.innerHTML = `
    <div class="wg-hl-backdrop" data-hl-close></div>
    <div class="wg-hl-dialog" role="dialog" aria-modal="true" aria-labelledby="wg-hl-title">
      <div class="wg-hl-head">
        <button type="button" class="wg-hl-x" data-hl-close aria-label="Cerrar">✕</button>
        <h3 id="wg-hl-title">Nueva historia destacada</h3>
      </div>
      <div class="wg-hl-body">
        <div data-step="name">
          <input id="wg-hl-name" class="wg-hl-input" maxlength="30" placeholder="Nombre de la historia destacada" />
          <button id="wg-hl-next" class="wg-hl-primary" type="button" disabled>Siguiente</button>
        </div>
        <div data-step="picker" hidden>
          <div class="wg-hl-picker-head">
            <span>Elige una historia</span>
            <button id="wg-hl-upload" class="wg-hl-secondary" type="button">Subir nueva</button>
            <input id="wg-hl-file" type="file" accept="image/*" hidden />
          </div>
          <div id="wg-hl-grid" class="wg-hl-grid"></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(modal);

  const viewer = document.createElement('div');
  viewer.className = 'wg-hl-viewer';
  viewer.hidden = true;
  viewer.innerHTML = `
    <button type="button" class="wg-hl-viewer-x" data-hl-viewer-close aria-label="Cerrar">✕</button>
    <div class="wg-hl-viewer-stage" data-hl-viewer-stage>
      <div class="wg-hl-viewer-progress" data-hl-viewer-progress></div>
      <img alt="Historia" data-hl-viewer-img />
      <div class="wg-hl-viewer-text" data-hl-viewer-text hidden></div>
      <div class="wg-hl-viewer-caption" data-hl-viewer-caption hidden></div>
      <div class="wg-hl-viewer-date" data-hl-viewer-date></div>
    </div>`;
  document.body.appendChild(viewer);

  const refs: Record<string, HTMLElement> = {
    modal,
    viewer,
    nameInput: modal.querySelector('#wg-hl-name') as HTMLElement,
    nextBtn: modal.querySelector('#wg-hl-next') as HTMLElement,
    stepName: modal.querySelector('[data-step="name"]') as HTMLElement,
    stepPicker: modal.querySelector('[data-step="picker"]') as HTMLElement,
    grid: modal.querySelector('#wg-hl-grid') as HTMLElement,
    uploadBtn: modal.querySelector('#wg-hl-upload') as HTMLElement,
    fileInput: modal.querySelector('#wg-hl-file') as HTMLElement,
    viewerStage: viewer.querySelector('[data-hl-viewer-stage]') as HTMLElement,
    viewerImg: viewer.querySelector('[data-hl-viewer-img]') as HTMLElement,
    viewerText: viewer.querySelector('[data-hl-viewer-text]') as HTMLElement,
    viewerCaption: viewer.querySelector('[data-hl-viewer-caption]') as HTMLElement,
    viewerDate: viewer.querySelector('[data-hl-viewer-date]') as HTMLElement,
    viewerProgress: viewer.querySelector('[data-hl-viewer-progress]') as HTMLElement,
  };
  modalRefs = refs;

  modal.querySelectorAll('[data-hl-close]').forEach((el) => {
    el.addEventListener('click', closeModal);
  });
  viewer.querySelector('[data-hl-viewer-close]')?.addEventListener('click', (event) => {
    event.stopPropagation();
    closeViewer();
  });
  viewer.addEventListener('click', (event) => {
    if (event.target === viewer) closeViewer();
  });
  refs.viewerStage.addEventListener('click', () => showNextStory());

  const input = refs.nameInput as HTMLInputElement;
  input.addEventListener('input', () => {
    const next = refs.nextBtn as HTMLButtonElement;
    next.disabled = input.value.trim().length === 0;
  });
  input.addEventListener('keydown', (event) => {
    if ((event as KeyboardEvent).key === 'Enter' && input.value.trim()) goToPicker();
  });

  refs.nextBtn.addEventListener('click', goToPicker);
  refs.uploadBtn.addEventListener('click', () => (refs.fileInput as HTMLInputElement).click());
  refs.fileInput.addEventListener('change', handleUpload);

  return refs;
}

function openModal(): void {
  const refs = ensureModal();
  playUiSound('whoosh');
  pendingTitle = '';
  const input = refs.nameInput as HTMLInputElement;
  input.value = '';
  (refs.nextBtn as HTMLButtonElement).disabled = true;
  refs.stepName.hidden = false;
  refs.stepPicker.hidden = true;
  refs.grid.innerHTML = '';
  refs.modal.hidden = false;
  window.setTimeout(() => input.focus(), 60);
}

function closeModal(): void {
  if (modalRefs) modalRefs.modal.hidden = true;
}

async function goToPicker(): Promise<void> {
  const refs = ensureModal();
  const input = refs.nameInput as HTMLInputElement;
  const title = input.value.trim();
  if (!title) return;
  pendingTitle = title;
  refs.stepName.hidden = true;
  refs.stepPicker.hidden = false;
  await loadStoriesGrid();
}

async function loadStoriesGrid(): Promise<void> {
  const refs = ensureModal();
  refs.grid.innerHTML = '<div class="wg-hl-empty">Cargando historias…</div>';

  const { data, error } = await supabase
    .from('stories')
    .select('*')
    .eq('user_id', targetUserId)
    .order('created_at', { ascending: false })
    .limit(60);

  if (error) {
    refs.grid.innerHTML = '<div class="wg-hl-empty">No se pudieron cargar tus historias.</div>';
    return;
  }

  const stories = (data || []) as Story[];
  if (!stories.length) {
    refs.grid.innerHTML = '<div class="wg-hl-empty">Aún no tienes historias. Sube una nueva.</div>';
    return;
  }

  const storyById = new Map(stories.map((story) => [story.id, story]));

  refs.grid.innerHTML = stories
    .map((story) => {
      const thumb = story.media_url
        ? `<img src="${esc(story.media_url)}" alt="Historia" loading="lazy" />`
        : `<div class="wg-hl-thumb-text" style="background:${esc(story.background || 'linear-gradient(135deg,#C98300,#8A0303)')}">${esc((story.text_content || '').slice(0, 80))}</div>`;
      return `<button type="button" class="wg-hl-thumb" data-story-id="${esc(story.id)}">${thumb}</button>`;
    })
    .join('');

  refs.grid.querySelectorAll('[data-story-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playUiSound('tap');
      const story = storyById.get(btn.getAttribute('data-story-id') || '');
      if (story) void createHighlight(story);
    });
  });
}

async function handleUpload(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) {
    showToast('Solo se aceptan imágenes', { type: 'error' });
    return;
  }
  if (file.size > 8 * 1024 * 1024) {
    showToast('La imagen no puede pasar de 8 MB', { type: 'error' });
    return;
  }

  const refs = ensureModal();
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const path = `${targetUserId}/${crypto.randomUUID()}.${ext}`;

  showToast('Subiendo historia…');
  const { error: uploadError } = await supabase.storage
    .from('stories')
    .upload(path, file, { contentType: file.type, upsert: false });

  if (uploadError) {
    const message = uploadError.message || '';
    showToast(
      /bucket/i.test(message) || /not found/i.test(message)
        ? 'Falta el bucket "stories" en Supabase. Corre 20261202_storage_buckets.sql'
        : 'No se pudo subir la imagen',
      { type: 'error' }
    );
    return;
  }

  const { data: pub } = supabase.storage.from('stories').getPublicUrl(path);
  const publicUrl = pub?.publicUrl || '';
  if (!publicUrl) {
    showToast('No se pudo obtener la URL de la imagen', { type: 'error' });
    return;
  }

  const { data, error } = await supabase
    .from('stories')
    .insert({ user_id: targetUserId, media_url: publicUrl })
    .select()
    .single();

  if (error || !data) {
    showToast('No se pudo guardar la historia', { type: 'error' });
    return;
  }

  await loadStoriesGrid();
  window.dispatchEvent(new CustomEvent('wg:story-created'));
  void refs;
}

async function createHighlight(story: Story): Promise<void> {
  const refs = ensureModal();
  const { data, error } = await supabase
    .from('highlights')
    .insert({ user_id: targetUserId, title: pendingTitle, cover_url: story.media_url || null })
    .select()
    .single();

  if (error || !data) {
    showToast('No se pudo crear la historia destacada', { type: 'error' });
    return;
  }

  await supabase.from('highlight_stories').insert({
    highlight_id: data.id,
    story_id: story.id,
    position: 0,
  });

  closeModal();
  playUiSound('success');
  showToast('Historia destacada creada');
  await refreshRow();
  void refs;
}

async function loadHighlights(userId: string): Promise<Highlight[]> {
  const { data, error } = await supabase
    .from('highlights')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) return [];
  return (data || []) as Highlight[];
}

function renderSkeletonRow(): void {
  if (!container) return;
  const item = `<div class="wg-hl-item wg-hl-item--sk">
      <span class="wg-hl-ring wg-hl-skel"></span>
      <span class="wg-hl-skel-label"></span>
    </div>`;
  container.innerHTML = `<div class="wg-hl-row">${item.repeat(6)}</div>`;
}

function renderRow(highlights: Highlight[]): void {
  if (!container) return;

  if (!isOwner && highlights.length === 0) {
    container.innerHTML = '';
    return;
  }

  const newButton = isOwner
    ? `<button type="button" class="wg-hl-item wg-hl-new" data-hl-new>
         <span class="wg-hl-ring">+</span>
         <span class="wg-hl-label">Destacada</span>
       </button>`
    : '';

  const storyButton = isOwner
    ? `<button type="button" class="wg-hl-item" data-hl-story>
         <span class="wg-hl-ring wg-hl-camera">📷</span>
         <span class="wg-hl-label">Historia</span>
       </button>`
    : '';

  const items = highlights
    .map(
      (highlight) => `
      <button type="button" class="wg-hl-item" data-hl-open="${esc(highlight.id)}">
        <span class="wg-hl-ring${seenHighlightIds.has(highlight.id) ? ' wg-hl-ring--seen' : ''}">
          ${highlight.cover_url ? `<img src="${esc(highlight.cover_url)}" alt="${esc(highlight.title)}" loading="lazy" />` : '<span class="wg-hl-placeholder">★</span>'}
        </span>
        <span class="wg-hl-label">${esc(highlight.title)}</span>
      </button>`,
    )
    .join('');

  container.innerHTML = `<div class="wg-hl-row">${storyButton}${items}${newButton}</div>`;

  container.querySelector('[data-hl-new]')?.addEventListener('click', openModal);
  container.querySelector('[data-hl-story]')?.addEventListener('click', () => {
    playUiSound('whoosh');
    openStoryComposer(targetUserId, async (story) => {
      await addStoryToHighlight(story);
    });
  });
  container.querySelectorAll('[data-hl-open]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-hl-open') || '';
      if (id) openHighlight(id);
    });
  });
}

async function refreshRow(): Promise<void> {
  const highlights = await loadHighlights(targetUserId);
  await loadSeenHighlights(highlights);
  renderRow(highlights);
}

async function loadSeenHighlights(highlights: Highlight[]): Promise<void> {
  seenHighlightIds = new Set();
  if (!viewerId || viewerId === targetUserId || highlights.length === 0) return;

  const ids = highlights.map((highlight) => highlight.id);
  getSeenHighlightIdsLocal(ids).forEach((id) => seenHighlightIds.add(id));

  // Vistas sincronizadas (si la tabla highlight_views ya existe).
  if (!highlightViewsReady) return;

  const { data, error } = await supabase
    .from('highlight_views')
    .select('highlight_id')
    .eq('viewer_id', viewerId)
    .in('highlight_id', ids);

  if (error) {
    // Migración pendiente: seguimos con la caché local sin romper la UI.
    highlightViewsReady = false;
    return;
  }

  (data || []).forEach((row: any) => {
    if (row.highlight_id) seenHighlightIds.add(row.highlight_id);
  });
}

function markHighlightSeen(highlightId: string): void {
  markHighlightSeenLocal(highlightId);
  seenHighlightIds.add(highlightId);

  if (!viewerId || viewerId === targetUserId || !highlightViewsReady) return;

  void (async () => {
    const { error } = await supabase
      .from('highlight_views')
      .upsert(
        { highlight_id: highlightId, viewer_id: viewerId },
        { onConflict: 'highlight_id,viewer_id', ignoreDuplicates: true }
      );

    if (error) {
      highlightViewsReady = false;
      console.warn('[highlights] No se pudo guardar la vista de la destacada:', error.message);
    }
  })();
}

async function addStoryToHighlight(story: StoryRecord): Promise<void> {
  const title = 'Historias';
  const { data: existing } = await supabase
    .from('highlights')
    .select('id')
    .eq('user_id', targetUserId)
    .eq('title', title)
    .maybeSingle();

  let highlightId = existing?.id as string | undefined;
  if (!highlightId) {
    const { data } = await supabase
      .from('highlights')
      .insert({ user_id: targetUserId, title, cover_url: story.media_url })
      .select('id')
      .single();
    highlightId = data?.id;
  }

  if (!highlightId) {
    showToast('No se pudo crear la destacada', { type: 'error' });
    return;
  }

  const { data: last } = await supabase
    .from('highlight_stories')
    .select('position')
    .eq('highlight_id', highlightId)
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle();

  const position = (last?.position ?? -1) + 1;

  await supabase.from('highlight_stories').insert({
    highlight_id: highlightId,
    story_id: story.id,
    position,
  });

  showToast('Historia publicada');
  await refreshRow();
  await refreshActiveStories();
}

async function refreshActiveStories(): Promise<void> {
  if (!avatarEl || !targetUserId) return;

  let { data, error } = await supabase
    .from('stories')
    .select('id, user_id, media_url, text_content, background, caption, created_at, expires_at, close_friends_only')
    .eq('user_id', targetUserId)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: true });

  if (error && /close_friends_only|column/i.test(error.message || '')) {
    ({ data, error } = await supabase
      .from('stories')
      .select('id, user_id, media_url, text_content, background, caption, created_at, expires_at')
      .eq('user_id', targetUserId)
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: true }));
  }

  if (error) {
    console.warn('[highlights] No se pudieron cargar las historias activas:', error.message);
    activeStories = [];
    activeStoriesSeen = false;
    applyStoryRing();
    return;
  }

  activeStories = (data || []) as Story[];
  activeStoriesSeen = false;
  if (viewerId && viewerId !== targetUserId && activeStories.length > 0) {
    try {
      const storyIds = activeStories.map((story) => story.id);
      const seen = getSeenStoryIdsLocal(storyIds);
      const { data: views, error } = await supabase
        .from('story_views')
        .select('story_id')
        .eq('viewer_id', viewerId)
        .in('story_id', storyIds);
      if (!error) {
        (views || []).forEach((row: any) => seen.add(row.story_id));
      }
      activeStoriesSeen = activeStories.every((story) => seen.has(story.id));
    } catch (err) {
      console.warn('[highlights] No se pudieron leer las vistas:', err);
    }
  }
  applyStoryRing();
}

function applyStoryRing(): void {
  if (!avatarEl) return;
  const wrap = avatarEl.closest('.ig-avatar-wrap') as HTMLElement | null;
  const hasStories = activeStories.length > 0;
  const closeOnly = activeStories.some((story) => Boolean((story as any).close_friends_only));
  wrap?.classList.toggle('ig-avatar-wrap--story', hasStories);
  wrap?.classList.toggle('ig-avatar-wrap--story-close', hasStories && closeOnly);
  wrap?.classList.toggle('ig-avatar-wrap--story-seen', hasStories && activeStoriesSeen);
  avatarEl.title = hasStories ? 'Ver historias' : '';
  avatarEl.style.cursor = hasStories ? 'pointer' : '';
}

function openStoriesViewer(stories: Story[], archive = false): void {
  const playable = stories
    .filter((story) => Boolean(story.media_url || story.text_content))
    .map((story) => ({ ...story, user_id: story.user_id || ownerProfile?.id || '' }));
  if (!playable.length || !ownerProfile) return;

  void openStoryViewer(
    { user: ownerProfile, stories: playable },
    {
      archive,
      onClose: () => {
        void refreshActiveStories();
        void refreshRow();
      },
    }
  );
}

async function openHighlight(highlightId: string): Promise<void> {
  const { data, error } = await supabase
    .from('highlight_stories')
    .select('position, stories:story_id(id, media_url, text_content, background, caption, created_at)')
    .eq('highlight_id', highlightId)
    .order('position', { ascending: true });

  if (error) {
    showToast('No se pudo abrir la historia', { type: 'error' });
    return;
  }

  const stories = (data || [])
    .map((row: any) => (Array.isArray(row.stories) ? row.stories[0] : row.stories))
    .filter(Boolean) as Story[];
  const playable = stories.filter((story) => Boolean(story.media_url || story.text_content));

  if (!playable.length) {
    showToast('Esta historia destacada está vacía');
    return;
  }

  markHighlightSeen(highlightId);
  openStoriesViewer(playable, true);
}

function renderViewerStory(): void {
  if (!modalRefs || viewerStories.length === 0) return;
  const story = viewerStories[viewerIndex];
  const img = modalRefs.viewerImg as HTMLImageElement;
  const text = modalRefs.viewerText as HTMLElement;
  const caption = modalRefs.viewerCaption as HTMLElement;
  const date = modalRefs.viewerDate as HTMLElement;
  const progress = modalRefs.viewerProgress as HTMLElement;

  if (story.media_url) {
    img.src = story.media_url;
    img.hidden = false;
    text.hidden = true;
    text.textContent = '';
    text.style.background = '';
  } else {
    img.hidden = true;
    img.removeAttribute('src');
    text.hidden = false;
    text.textContent = story.text_content || '';
    text.style.background = story.background || 'linear-gradient(135deg,#C98300,#8A0303)';
  }

  if (story.caption) {
    caption.textContent = story.caption;
    caption.hidden = false;
  } else {
    caption.hidden = true;
    caption.textContent = '';
  }

  const created = new Date(story.created_at);
  date.textContent = Number.isNaN(created.getTime())
    ? ''
    : created.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });

  progress.innerHTML = viewerStories
    .map((_, index) => `<span class="${index === viewerIndex ? 'active' : ''}"></span>`)
    .join('');
}

function showNextStory(): void {
  if (!modalRefs || viewerStories.length === 0) return;
  viewerIndex = (viewerIndex + 1) % viewerStories.length;
  renderViewerStory();
}

function closeViewer(): void {
  if (!modalRefs) return;
  modalRefs.viewer.hidden = true;
  (modalRefs.viewerImg as HTMLImageElement).removeAttribute('src');
  (modalRefs.viewerText as HTMLElement).textContent = '';
  (modalRefs.viewerProgress as HTMLElement).innerHTML = '';
  viewerStories = [];
  viewerIndex = 0;
}

export async function initHighlights(containerId: string, userId: string): Promise<void> {
  const el = document.getElementById(containerId);
  if (!el || !userId) return;

  container = el;
  targetUserId = userId;
  ensureStyles();
  ensureModal();
  renderSkeletonRow();

  const { data } = await supabase.auth.getSession();
  const me = data?.session?.user?.id || null;
  viewerId = me;
  isOwner = Boolean(me && me === userId);

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, username, nombre, avatar_url')
    .eq('id', userId)
    .maybeSingle();
  ownerProfile = profile
    ? {
        id: profile.id,
        username: profile.username || null,
        nombre: profile.nombre || null,
        avatar_url: profile.avatar_url || null,
      }
    : { id: userId, username: null, nombre: null, avatar_url: null };

  avatarEl = document.getElementById('ig-avatar');
  if (avatarEl && avatarEl.dataset.storyBound !== '1') {
    avatarEl.dataset.storyBound = '1';
    avatarEl.addEventListener('click', () => {
      if (activeStories.length === 0) return;
      playUiSound('tap');
      openStoriesViewer(activeStories);
    });
  }

  await refreshActiveStories();
  await refreshRow();
}
