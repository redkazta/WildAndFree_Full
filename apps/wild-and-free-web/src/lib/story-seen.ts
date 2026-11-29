// Caché local de historias y destacadas vistas.
// Sirve como respaldo inmediato del servidor: pinta el anillo blanco aunque
// la escritura en Supabase tarde o falle.

const STORY_KEY = 'wg_seen_stories_v1';
const HIGHLIGHT_KEY = 'wg_seen_highlights_v1';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 2000;

type SeenMap = Record<string, number>;

function read(key: string): SeenMap {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function write(key: string, map: SeenMap): void {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // localStorage lleno o bloqueado: no rompemos la app.
  }
}

function prune(map: SeenMap): SeenMap {
  const now = Date.now();
  const entries = Object.entries(map)
    .filter(([, at]) => Number(at) > 0 && now - Number(at) < MAX_AGE_MS)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, MAX_ENTRIES);

  const next: SeenMap = {};
  entries.forEach(([id, at]) => { next[id] = Number(at); });
  return next;
}

function markSeen(key: string, id: string): void {
  if (!id) return;
  const map = read(key);
  map[id] = Date.now();
  write(key, prune(map));
}

function getSeenIds(key: string, ids?: string[]): Set<string> {
  const map = prune(read(key));
  write(key, map);
  const allowed = ids ? new Set(ids) : null;
  const seen = new Set<string>();
  Object.keys(map).forEach((id) => {
    if (!allowed || allowed.has(id)) seen.add(id);
  });
  return seen;
}

export function markStorySeenLocal(storyId: string): void {
  markSeen(STORY_KEY, storyId);
}

export function getSeenStoryIdsLocal(storyIds?: string[]): Set<string> {
  return getSeenIds(STORY_KEY, storyIds);
}

export function markHighlightSeenLocal(highlightId: string): void {
  markSeen(HIGHLIGHT_KEY, highlightId);
}

export function getSeenHighlightIdsLocal(highlightIds?: string[]): Set<string> {
  return getSeenIds(HIGHLIGHT_KEY, highlightIds);
}
