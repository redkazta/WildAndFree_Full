// Crea (o repara) el admin admin@wildgvng.com.mx
// Requiere SUPABASE_URL + SUPABASE_SERVICE_KEY (service_role / secret key).
// Uso:  node create-admin.cjs
//
// La llave se puede poner en .env (está en .gitignore):
//   SUPABASE_URL=https://hepsyuwaymwlvyaddecs.supabase.co
//   SUPABASE_SERVICE_KEY=sb_secret_...

const fs = require('fs');
const path = require('path');

function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    const p = path.join(process.cwd(), file);
    if (!fs.existsSync(p)) continue;
    for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const value = m[2].trim().replace(/^["']|["']$/g, '');
      if (!process.env[m[1]]) process.env[m[1]] = value;
    }
  }
}
loadEnv();

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.PUBLIC_SUPABASE_URL ||
  'https://hepsyuwaymwlvyaddecs.supabase.co';
const SERVICE_KEY =
  process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

const EMAIL = 'admin@wildgvng.com.mx';
const PASSWORD = 'Admin1122**';
const META = { nombre: 'Kazta Admin', username: 'kazta_admin' };

if (!SERVICE_KEY) {
  console.error('Falta SUPABASE_SERVICE_KEY (service_role) en .env o en el entorno.');
  process.exit(1);
}

async function api(pathname, options = {}) {
  const res = await fetch(SUPABASE_URL + pathname, {
    ...options,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { res, data };
}

async function findUser() {
  const { data } = await api('/auth/v1/admin/users?page=1&per_page=200');
  const users = data?.users || [];
  return users.find((u) => (u.email || '').toLowerCase() === EMAIL) || null;
}

async function createOrUpdateUser() {
  const existing = await findUser();

  if (existing) {
    const { res, data } = await api(`/auth/v1/admin/users/${existing.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        password: PASSWORD,
        email_confirm: true,
        user_metadata: META,
      }),
    });
    if (!res.ok) throw new Error('No se pudo actualizar el usuario: ' + JSON.stringify(data));
    return existing.id;
  }

  const { res, data } = await api('/auth/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify({
      email: EMAIL,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: META,
    }),
  });
  if (!res.ok || !data?.id) {
    throw new Error('No se pudo crear el usuario: ' + JSON.stringify(data));
  }
  return data.id;
}

async function main() {
  console.log('→ Creando/confirmando', EMAIL);
  const userId = await createOrUpdateUser();
  console.log('✅ user id:', userId);

  // Perfil (service_role ignora RLS)
  const profile = await api('/rest/v1/profiles?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
    body: JSON.stringify({
      id: userId,
      nombre: META.nombre,
      username: META.username,
    }),
  });
  if (!profile.res.ok) {
    console.warn('⚠️  Perfil:', JSON.stringify(profile.data));
  } else {
    console.log('✅ perfil actualizado');
  }

  // Rol admin
  const roles = await api('/rest/v1/roles?select=id,internal_name&internal_name=eq.admin');
  const adminRole = (roles.data || [])[0];
  if (!adminRole) throw new Error('No existe el rol admin en public.roles');

  await api(`/rest/v1/user_roles?user_id=eq.${userId}`, { method: 'DELETE' });
  const insert = await api('/rest/v1/user_roles', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ user_id: userId, role_id: adminRole.id }),
  });
  if (!insert.res.ok) {
    throw new Error('No se pudo asignar el rol: ' + JSON.stringify(insert.data));
  }

  const check = await api(
    `/rest/v1/user_roles?select=roles(name,internal_name)&user_id=eq.${userId}`,
  );
  console.log('✅ roles:', JSON.stringify(check.data));
  console.log('');
  console.log('Listo: admin@wildgvng.com.mx / Admin1122**');
}

main().catch((error) => {
  console.error('❌', error.message);
  process.exit(1);
});
