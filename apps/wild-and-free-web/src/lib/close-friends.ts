// Distintivo de close friends: estrella azul sobre el avatar.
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
  --wg-star-size: 22px;
  display: inline-flex; align-items: center; justify-content: center;
  width: var(--wg-star-size); height: var(--wg-star-size);
  border-radius: 50%; flex-shrink: 0;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  font-size: calc(var(--wg-star-size) * .56); line-height: 1; color: #fff;
  background: linear-gradient(150deg, #7DD3FC 0%, #38BDF8 45%, #0284C7 100%);
  text-shadow: 0 1px 2px rgba(2, 32, 56, .35);
  box-shadow: 0 2px 8px rgba(2, 132, 199, .55), 0 0 0 1.5px rgba(224, 242, 254, .55);
  pointer-events: none; user-select: none;
}
.wg-close-star[hidden] { display: none !important; }
[data-theme="light"] .wg-close-star {
  box-shadow: 0 2px 8px rgba(2, 132, 199, .4), 0 0 0 1.5px #fff;
}
.wg-star-host { position: relative; display: inline-flex; flex-shrink: 0; }
.wg-star-host > .wg-close-star {
  position: absolute; left: 50%; bottom: 1px; transform: translateX(-50%);
  z-index: 4;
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

export function createCloseStar(extraClass = '', size = 0): HTMLElement {
  ensureCloseStarStyles();
  const star = document.createElement('span');
  star.className = `wg-close-star${extraClass ? ` ${extraClass}` : ''}`;
  star.textContent = '★';
  if (size > 0) star.style.setProperty('--wg-star-size', `${size}px`);
  star.setAttribute('role', 'img');
  star.setAttribute('aria-label', 'Te tiene en close friends');
  star.title = 'Te tiene en close friends';
  return star;
}

export function closeStarMarkup(
  owners: Set<string> | null | undefined,
  userId: string | null | undefined,
  extraClass = '',
  size = 0,
): string {
  if (!ownsCloseStar(owners, userId)) return '';
  ensureCloseStarStyles();
  const sizeStyle = size > 0 ? ` style="--wg-star-size:${size}px"` : '';
  return `<span class="wg-close-star${extraClass ? ` ${extraClass}` : ''}"${sizeStyle} role="img" aria-label="Te tiene en close friends" title="Te tiene en close friends">★</span>`;
}
