// Nieve 5X RÁPIDA y AGRESIVA — saturadísima, se apila y derrite lento
(function initSnowstorm(attempts = 0) {
	if (typeof snowStorm === 'undefined') {
		if (attempts < 100) {
			setTimeout(() => initSnowstorm(attempts + 1), 100);
		}
		return;
	}
	if (document.body.classList.contains('xmas-theme')) {
		snowStorm.excludeMobile = false;
		snowStorm.flakesMax = 2200;          // 5X más copos (era 1400)
		snowStorm.flakesMaxActive = 2000;    // 5X más activos (era 1200)
		snowStorm.animationInterval = 4;     // 2X más rápido (era 8)
		snowStorm.useGPU = true;
		snowStorm.snowColor = '#ffffff';
		snowStorm.snowCharacter = '❄';
		snowStorm.snowStick = true;          // se apila abajo
		snowStorm.useMeltEffect = true;      // derrite lento
		snowStorm.meltFrameCount = 500;      // ~15 capas antes de derretirse
		snowStorm.useTwinkleEffect = true;
		snowStorm.vMaxX = 10;                // viento MUY fuerte lateral
		snowStorm.vMaxY = 10;                // caída rápida vertical
		snowStorm.flakeWidth = 25;           // copos más grandes
		snowStorm.flakeHeight = 25;
		snowStorm.zIndex = 9999;
		snowStorm.freezeOnBlur = true;
		snowStorm.followMouse = true;
		snowStorm.flakeLeftOffset = 0;
		snowStorm.flakeRightOffset = 0;
		snowStorm.flakeBottom = null;
		snowStorm.targetElement = document.body;

		// Turbulencia vertical intensa (sube y baja mucho)
		const originalMove = snowStorm.move;
		snowStorm.move = function() {
			originalMove.call(this);
			this.flakes.forEach(f => {
				if (f.active === 1) {
					// Oscilación vertical más marcada
					f.y += Math.sin(Date.now() * 0.002 + f.x * 0.02) * 1.2;
					// Movimiento horizontal fuerte
					f.x += Math.cos(Date.now() * 0.001 + f.y * 0.01) * 0.8;
				}
			});
		};

		if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			snowStorm.start();
		}
	}
})();