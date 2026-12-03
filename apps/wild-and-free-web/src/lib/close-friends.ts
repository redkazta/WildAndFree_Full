// Distintivo de close friends: estrellita azul junto al nombre.
// Indica que ese usuario te tiene agregado a sus close friends.

import { supabase } from './supabase';

const STYLE_ID = 'wg-close-star-style';

let cacheViewerId: string | null = null;
let cachedOwners: Set<string> | null = null;
let pending: Promise<Set<string>> | null = null;

export function ensureCloseStarStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.wg-close-star {
  display: inline-flex; align-items: center; justify-content: center;
  width: 15px; height: 15px; border-radius: 50%; flex-shrink: 0;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: 10px; line-height: 1; color: #38BDF8;
  background: radial-gradient(circle at 32% 26%, rgba(125, 211, 252, .42), rgba(14, 165, 233, .12) 68%, transparent 100%);
  text-shadow: 0 0 8px rgba(56, 189, 248, .85);
  filter: drop-shadow(0 0 6px rgba(14, 165, 233, .35));
  pointer-events: none; user-select: none;
}
.wg-close-star[hidden] { display: none !important; }
[data-theme="light"] .wg-close-star {
  color: #0369A1;
  background: radial-gradient(circle at 32% 26%, rgba(14, 165, 233, .22), rgba(14, 165, 233, .05) 70%, transparent 100%);
  text-shadow: none;
  filter: none;
}
`;
  document.head.appendChild(style);
}

// Devuelve los IDs de los usuarios que tienen a `viewerId` en sus close friends.
export async function getCloseFriendOwnerIds(
  viewerId: string | null | undefined,
): Promise<Set<string>> {
  if (!viewerId) return new Set();

  if (cacheViewerId === viewerId) {
    if (pending) return pending;
    if (cachedOwners) return cachedOwners;
  }

  cacheViewerId = viewerId;
  cachedOwners = null;
  pending = (async () => {
    const owners = new Set<string>();
    try {
      const { data, error } = await supabase
        .from('close_friends')
        .select('owner_id')
        .eq('friend_id', viewerId)
        .limit(500);

      if (error) {
        console.warn('[close-friends] No se pudo cargar el distintivo:', error.message);
        return owners;
      }

      (data || []).forEach((row: any) => {
        if (row?.owner_id) owners.add(row.owner_id);
      });
      cachedOwners = owners;
      return owners;
    } catch (err) {
      console.warn('[close-friends] Error al cargar el distintivo:', err);
      return owners;
    } finally {
      pending = null;
    }
  })();

  return pending;
}

export function ownsCloseStar(
  owners: Set<string> | null | undefined,
  userId: string | null | undefined,
): boolean {
  return Boolean(owners && userId && owners.has(userId));
}

export function createCloseStar(extraClass = ''): HTMLElement {
  ensureCloseStarStyles();
  const star = document.createElement('span');
  star.className = `wg-close-star${extraClass ? ` ${extraClass}` : ''}`;
  star.textContent = '★';
  star.setAttribute('role', 'img');
  star.setAttribute('aria-label', 'Te tiene en close friends');
  star.title = 'Te tiene en close friends';
  return star;
}

export function closeStarMarkup(
  owners: Set<string> | null | undefined,
  userId: string | null | undefined,
  extraClass = '',
): string {
  if (!ownsCloseStar(owners, userId)) return '';
  ensureCloseStarStyles();
  return `<span class="wg-close-star${extraClass ? ` ${extraClass}` : ''}" role="img" aria-label="Te tiene en close friends" title="Te tiene en close friends">★</span>`;
}
