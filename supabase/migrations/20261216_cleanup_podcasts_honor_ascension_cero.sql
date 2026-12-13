-- =====================================================
-- Limpieza a cero — Podcasts / Honor / Ascensión (+ seguros Versus/Eventos)
-- MANUAL: ejecutar una sola vez, consciente, DESPUÉS de 20261215.
-- NO incluir en run-migrations.cjs (auto-run).
-- Alcance cerrado: solo estas secciones. No toca Radio, Música, Liga,
-- crew_posts ni perfiles reales.
-- =====================================================

BEGIN;

-- ── Conteos previos ──
SELECT 'antes' AS fase,
  (SELECT count(*) FROM public.podcast_episodes) AS podcast_episodes,
  (SELECT count(*) FROM public.honor_standings) AS honor_rows,
  (SELECT count(*) FROM public.ascension_participants) AS ascension_rows,
  (SELECT count(*) FROM public.freestylers) AS freestylers_total;

-- ── 1) Tablas nuevas: borrar solo semilla marcada ──
DELETE FROM public.podcast_episodes WHERE is_seed = TRUE;
DELETE FROM public.honor_standings WHERE is_seed = TRUE;
DELETE FROM public.ascension_participants WHERE is_seed = TRUE;

-- Si durante desarrollo se cargaron filas de prueba SIN is_seed en estas
-- tablas nuevas, descomentar UNA línea a la vez y ejecutar a propósito:
-- TRUNCATE public.podcast_episodes RESTART IDENTITY CASCADE;
-- TRUNCATE public.honor_standings RESTART IDENTITY CASCADE;
-- TRUNCATE public.ascension_participants RESTART IDENTITY CASCADE;

-- ── 2) Versus: freestylers mock SOLO si coinciden slugs exactos del mock ──
-- y no tienen battles/stats/asociaciones reales que perder.
DELETE FROM public.freestyler_stats
WHERE freestyler_id IN (
  SELECT id FROM public.freestylers
  WHERE slug IN (
    'rayos-x','sombra-47','fuego-lirico','diamante-negro','neon-kid',
    'relampago','garras','tormenta','vibora-x','luna-negra',
    'rojo-fuego','ciber-punk','fantasma-g','microfono-de-hierro','rosa-de-terciopelo',
    'toxico-b','llamarada-solar','hielo-seco','la-bestia','karmma'
  )
  AND NOT EXISTS (SELECT 1 FROM public.versus_battles b WHERE b.freestyler1_id = freestylers.id OR b.freestyler2_id = freestylers.id OR b.winner_id = freestylers.id)
  AND NOT EXISTS (SELECT 1 FROM public.honor_standings h WHERE h.freestyler_id = freestylers.id)
  AND NOT EXISTS (SELECT 1 FROM public.ascension_participants a WHERE a.freestyler_id = freestylers.id)
);

DELETE FROM public.freestylers
WHERE slug IN (
    'rayos-x','sombra-47','fuego-lirico','diamante-negro','neon-kid',
    'relampago','garras','tormenta','vibora-x','luna-negra',
    'rojo-fuego','ciber-punk','fantasma-g','microfono-de-hierro','rosa-de-terciopelo',
    'toxico-b','llamarada-solar','hielo-seco','la-bestia','karmma'
  )
  AND NOT EXISTS (SELECT 1 FROM public.versus_battles b WHERE b.freestyler1_id = freestylers.id OR b.freestyler2_id = freestylers.id OR b.winner_id = freestylers.id)
  AND NOT EXISTS (SELECT 1 FROM public.honor_standings h WHERE h.freestyler_id = freestylers.id)
  AND NOT EXISTS (SELECT 1 FROM public.ascension_participants a WHERE a.freestyler_id = freestylers.id);

-- ── 3) Eventos: ejemplo SOLO por ids/slugs deterministas del fallback ──
DELETE FROM public.tickets
WHERE event_id IN (
  SELECT id FROM public.events
  WHERE id::text IN ('e1','e2','e3')
     OR slug IN ('wild-battle-vol-12','noche-underground','meet-greet-crew')
     OR name IN ('WILD BATTLE VOL. 12','NOCHE UNDERGROUND','MEET & GREET CREW')
);
DELETE FROM public.event_sponsors
WHERE event_id IN (
  SELECT id FROM public.events
  WHERE slug IN ('wild-battle-vol-12','noche-underground','meet-greet-crew')
     OR name IN ('WILD BATTLE VOL. 12','NOCHE UNDERGROUND','MEET & GREET CREW')
);
DELETE FROM public.events
WHERE slug IN ('wild-battle-vol-12','noche-underground','meet-greet-crew')
   OR name IN ('WILD BATTLE VOL. 12','NOCHE UNDERGROUND','MEET & GREET CREW');

-- ── Conteos posteriores (objetivo: 0 en las tres tablas nuevas) ──
SELECT 'despues' AS fase,
  (SELECT count(*) FROM public.podcast_episodes) AS podcast_episodes,
  (SELECT count(*) FROM public.honor_standings) AS honor_rows,
  (SELECT count(*) FROM public.ascension_participants) AS ascension_rows,
  (SELECT count(*) FROM public.freestylers) AS freestylers_total,
  (SELECT count(*) FROM public.events) AS events_total;

COMMIT;
