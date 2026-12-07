// ═══════════════════════════════════════════════════════════════════
// WILD GVNG — NIEVE NAVIDEÑA (canvas)
// - Cae densa y rápida.
// - Se ACUMULA en capas reales abajo (cada copo suma a la capa).
// - Solo empieza a derretir cuando la capa llega a un umbral (STACK_THRESHOLD).
// - Se desactiva si <body> no tiene la clase "xmas-theme".
// Para remover: quitar "xmas-theme" del <body> y borrar el <script src="/snow.js">.
// ═══════════════════════════════════════════════════════════════════
(function () {
	if (window.__wgSnowLoaded) {
		if (window.__wgSnowEnsure) window.__wgSnowEnsure();
		return;
	}
	window.__wgSnowLoaded = true;

	const TAU = Math.PI * 2;
	const CELL = 4; // ancho de columna de nieve acumulada (px)

	// ── Parámetros de INTENSIDAD ──
	const FLAKES_PER_PX = 1 / 2.4; // copos activos por píxel de ancho (~832 en 2000px)
	const FLAKE_MAX = 1400;        // tope absoluto de copos
	const FLAKE_MIN = 220;

	// ── Parámetros de ACUMULACIÓN ──
	// Objetivo: ~15 capas de nieve apiladas antes de empezar a derretir.
	const LAYER_PX = 16;           // grosor de referencia de una "capa" (px)
	const LAYERS = 15;             // cuántas capas se apilan antes de derretir
	const STACK_THRESHOLD = 0.98;  // % del tope que debe alcanzar antes de derretir
	const DEPOSIT_K = 8;           // cuánto aporta cada copo a la capa
	const MELT_PER_FRAME = 0.35;   // px por frame de derretimiento (lento, solo tras llenar)

	let loopToken = 0;
	let currentResize = null;

	window.addEventListener('resize', () => {
		if (currentResize) currentResize();
	});

	function start() {
		if (!document.body || !document.body.classList.contains('xmas-theme')) return;
		if (document.getElementById('wg-snow-canvas')) return;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		const canvas = document.createElement('canvas');
		canvas.id = 'wg-snow-canvas';
		canvas.setAttribute('aria-hidden', 'true');
		canvas.style.cssText =
			'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999;';
		document.body.appendChild(canvas);
		const ctx = canvas.getContext('2d');
		const token = ++loopToken;

		let W = 0;
		let H = 0;
		let cols = 0;
		let dpr = 1;
		let ground = new Float32Array(0); // altura acumulada por columna (px)
		let groundMax = 0;                // H * MAX_ACCUM
		let hasFilled = false;            // ¿la capa ya llegó al umbral? -> empieza a derretir
		const flakes = [];
		let flakeCount = 0;
		let t = 0;

		function makeFlake(initial) {
			return {
				x: Math.random() * W,
				y: initial ? Math.random() * H : -10 - Math.random() * 80,
				vy: 1.6 + Math.random() * 2.6,     // caída rápida
				vx: (Math.random() - 0.5) * 0.8,   // deriva base
				r: 1.2 + Math.random() * 2.6,      // copos de 1.2 a 3.8px
				phase: Math.random() * TAU,
				sway: 0.6 + Math.random() * 1.4,
			};
		}

		function resize() {
			dpr = Math.min(window.devicePixelRatio || 1, 2);
			W = window.innerWidth;
			H = window.innerHeight;
			canvas.width = Math.floor(W * dpr);
			canvas.height = Math.floor(H * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

			cols = Math.ceil(W / CELL) + 1;
			ground = new Float32Array(cols);
			// tope de capa = 15 capas de LAYER_PX (sin pasar el 55% de la pantalla)
			groundMax = Math.min(H * 0.55, LAYER_PX * LAYERS);
			hasFilled = false;

			flakeCount = Math.max(FLAKE_MIN, Math.min(FLAKE_MAX, Math.round(W * FLAKES_PER_PX)));
			while (flakes.length < flakeCount) flakes.push(makeFlake(true));
			flakes.length = flakeCount;
			for (const f of flakes) {
				if (f.x > W) f.x = Math.random() * W;
				if (f.y > H) f.y = Math.random() * H;
			}
		}

		// Añade nieve acumulada repartiendo en columnas vecinas (montículo suave).
		function deposit(col, amount) {
			const spread = 2;
			for (let i = -spread; i <= spread; i++) {
				const c = col + i;
				if (c < 0 || c >= cols) continue;
				const w = 1 - Math.abs(i) / (spread + 1);
				ground[c] = Math.min(groundMax, ground[c] + amount * w);
			}
		}

		function frame() {
			if (token !== loopToken || !canvas.isConnected) return;
			t += 0.016;

			// Suavizado de la capa: una pasada ligera para difuminar picos.
			// (no reduce masa total, solo redistribuye -> no "desaparece")
			for (let c = 1; c < cols - 1; c++) {
				const avg = (ground[c - 1] + ground[c] + ground[c + 1]) / 3;
				ground[c] += (avg - ground[c]) * 0.25;
			}

			// ¿Ya se llenó la capa hasta el umbral?
			if (!hasFilled) {
				let peak = 0;
				for (let c = 0; c < cols; c++) if (ground[c] > peak) peak = ground[c];
				if (peak >= groundMax * STACK_THRESHOLD) hasFilled = true;
			}

			// Derretir SOLO cuando la capa ya se llenó (y de forma lenta).
			if (hasFilled) {
				for (let c = 0; c < cols; c++) {
					if (ground[c] > 0) ground[c] = Math.max(0, ground[c] - MELT_PER_FRAME);
				}
				let peak = 0;
				for (let c = 0; c < cols; c++) if (ground[c] > peak) peak = ground[c];
				// si baja mucho tras derretir, se vuelve a permitir acumulación plena
				if (peak < groundMax * 0.35) hasFilled = false;
			}

			ctx.clearRect(0, 0, W, H);

			// ── Copos ──
			ctx.beginPath();
			for (const f of flakes) {
				f.phase += f.sway * 0.016;
				const wind = Math.sin(t * 0.9 + f.phase) * 0.9 + f.vx;
				f.x += wind;
				f.y += f.vy;

				if (f.x < -6) f.x = W + 6;
				else if (f.x > W + 6) f.x = -6;

				const col = Math.min(cols - 1, Math.max(0, Math.floor(f.x / CELL)));
				const surface = H - ground[col];
				if (f.y + f.r >= surface) {
					deposit(col, f.r * DEPOSIT_K);
					f.x = Math.random() * W;
					f.y = -10 - Math.random() * 60;
					f.phase = Math.random() * TAU;
					continue;
				}

				ctx.moveTo(f.x + f.r, f.y);
				ctx.arc(f.x, f.y, f.r, 0, TAU);
			}
			ctx.fillStyle = 'rgba(255,255,255,0.92)';
			ctx.fill();

			// ── Capa acumulada (sombreada y con brillo final) ──
			if (cols > 1) {
				ctx.beginPath();
				ctx.moveTo(0, H);
				for (let c = 0; c < cols; c++) {
					ctx.lineTo(c * CELL, H - ground[c]);
				}
				ctx.lineTo(W, H);
				ctx.closePath();
				ctx.fillStyle = 'rgba(255,255,255,0.95)';
				ctx.fill();
			}

			requestAnimationFrame(frame);
		}

		currentResize = resize;
		resize();
		requestAnimationFrame(frame);
	}

	window.__wgSnowEnsure = start;
	start();
	document.addEventListener('astro:page-load', start);
	document.addEventListener('astro:after-swap', start);
})();
