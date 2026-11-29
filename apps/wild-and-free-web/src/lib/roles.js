// Resolución canónica de roles para toda la web (build + cliente).
// Claves canónicas: admin | staff | artist | fan
// La tabla `roles` tiene nombres históricos inconsistentes
// (CEO WildGvng, Manager, Artista, Fan, admin...), así que aquí se normalizan
// todos a una sola clave estable.

const ALIASES = {
  admin: ['owner', 'admin', 'administrador', 'administrator', 'ceo', 'ceo wildgvng', 'ceo wild gvng', 'fundador', 'founder'],
  staff: ['staff', 'manager', 'gerente', 'moderator', 'moderador', 'coordinator', 'coordinador'],
  artist: ['artist', 'artista', 'talento', 'talent'],
  fan: ['fan', 'fans', 'user', 'usuario', 'guest', 'invitado'],
};

const ALIAS_TO_KEY = {};
for (const [key, aliases] of Object.entries(ALIASES)) {
  for (const alias of aliases) ALIAS_TO_KEY[alias] = key;
}

export const ROLE_RANK = { admin: 5, staff: 4, artist: 3, fan: 2, guest: 0 };

export const ROLE_LABELS = {
  admin: 'Admin',
  staff: 'Staff',
  artist: 'Artista',
  fan: 'Fan',
  guest: 'Invitado',
};

/** Convierte cualquier nombre de rol en `admin | staff | artist | fan`. */
export function normalizeRoleKey(value) {
  if (value == null) return null;
  const raw = String(value).trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  if (!raw) return null;
  if (ALIAS_TO_KEY[raw]) return ALIAS_TO_KEY[raw];
  // staff_manager, staff marketing, staff_marketing... caen aquí
  if (raw.startsWith('staff')) return 'staff';
  return null;
}

/** Elige la clave canónica con mayor jerarquía de una lista de nombres. */
export function pickHighestRole(roles) {
  const keys = (roles || [])
    .map((role) => normalizeRoleKey(role))
    .filter(Boolean);
  if (keys.length === 0) return null;
  return keys.reduce((best, key) => ((ROLE_RANK[key] ?? 0) > (ROLE_RANK[best] ?? 0) ? key : best));
}

export function roleLabel(value) {
  const key = normalizeRoleKey(value);
  return ROLE_LABELS[key] || 'Fan';
}
