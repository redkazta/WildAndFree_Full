// Caché local de historias vistas. Sirve como respaldo inmediato del servidor:
// pinta el anillo blanco aunque la escritura en Supabase tarde o falle.

const KEY = 'wg_seen_stories_v1';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 2000;

type SeenMap = Record<string, number>;

function read(): SeenMap {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function write(map: SeenMap): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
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

export function markStorySeenLocal(storyId: string): void {
  if (!storyId) return;
  const map = read();
  map[storyId] = Date.now();
  write(prune(map));
}

export function getSeenStoryIdsLocal(storyIds?: string[]): Set<string> {
  const map = prune(read());
  write(map);
  const allowed = storyIds ? new Set(storyIds) : null;
  const seen = new Set<string>();
  Object.keys(map).forEach((id) => {
    if (!allowed || allowed.has(id)) seen.add(id);
  });
  return seen;
}
