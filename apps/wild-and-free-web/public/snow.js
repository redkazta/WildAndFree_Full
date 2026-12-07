(function () {
	if (window.__wgSnowLoaded) {
		if (window.__wgSnowEnsure) window.__wgSnowEnsure();
		return;
	}
	window.__wgSnowLoaded = true;

	const TAU = Math.PI * 2;
	const CELL = 4;
	const MAX_ACCUM = 0.15;
	const MELT = 0.015;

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
		let ground = new Float32Array(0);
		const flakes = [];
		let flakeCount = 0;
		let t = 0;

		function makeFlake(initial) {
			return {
				x: Math.random() * W,
				y: initial ? Math.random() * H : -10 - Math.random() * 60,
				vy: 0.7 + Math.random() * 1.4,
				r: 1 + Math.random() * 2.2,
				phase: Math.random() * TAU,
				sway: 0.5 + Math.random() * 0.9,
			};
		}

		function resize() {
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			W = window.innerWidth;
			H = window.innerHeight;
			canvas.width = Math.floor(W * dpr);
			canvas.height = Math.floor(H * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

			cols = Math.ceil(W / CELL) + 1;
			ground = new Float32Array(cols);

			flakeCount = Math.max(70, Math.min(520, Math.round(W / 2.8)));
			while (flakes.length < flakeCount) flakes.push(makeFlake(true));
			flakes.length = flakeCount;
			for (const f of flakes) {
				if (f.x > W) f.x = Math.random() * W;
				if (f.y > H) f.y = Math.random() * H;
			}
		}

		function deposit(col, amount) {
			const cap = H * MAX_ACCUM;
			const spread = 3;
			for (let i = -spread; i <= spread; i++) {
				const c = col + i;
				if (c < 0 || c >= cols) continue;
				const w = 1 - Math.abs(i) / (spread + 1);
				ground[c] = Math.min(cap, ground[c] + amount * w);
			}
		}

		function frame() {
			if (token !== loopToken || !canvas.isConnected) return;
			t += 0.016;
			ctx.clearRect(0, 0, W, H);

			for (let c = 0; c < cols; c++) {
				if (ground[c] > 0) ground[c] = Math.max(0, ground[c] - MELT);
			}

			ctx.beginPath();
			for (const f of flakes) {
				f.phase += f.sway * 0.016;
				const wind = Math.sin(t * 0.6 + f.phase) * 0.7;
				f.x += wind;
				f.y += f.vy;

				if (f.x < -4) f.x = W + 4;
				else if (f.x > W + 4) f.x = -4;

				const col = Math.min(cols - 1, Math.max(0, Math.floor(f.x / CELL)));
				const surface = H - ground[col];
				if (f.y + f.r >= surface) {
					deposit(col, f.r * 3);
					f.x = Math.random() * W;
					f.y = -10 - Math.random() * 40;
					f.phase = Math.random() * TAU;
					continue;
				}

				ctx.moveTo(f.x + f.r, f.y);
				ctx.arc(f.x, f.y, f.r, 0, TAU);
			}
			ctx.fillStyle = 'rgba(255,255,255,0.9)';
			ctx.fill();

			if (cols > 1) {
				ctx.beginPath();
				ctx.moveTo(0, H);
				for (let c = 0; c < cols; c++) {
					ctx.lineTo(c * CELL, H - ground[c]);
				}
				ctx.lineTo(W, H);
				ctx.closePath();
				ctx.fillStyle = 'rgba(255,255,255,0.94)';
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
})();
