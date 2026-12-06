// Nieve 10X RÁPIDA y AGRESIVA — saturadísima, se apila y DELITE lentamente
(function initSnowstorm(attempts = 0) {
	if (typeof snowStorm === 'undefined') {
		if (attempts < 100) {
			setTimeout(() => initSnowstorm(attempts + 1), 100);
		}
		return;
	}
	if (document.body.classList.contains('xmas-theme')) {
		snowStorm.excludeMobile = false;
		snowStorm.flakesMax = 3500;          // 10X más copos (era 2200)
		snowStorm.flakesMaxActive = 3000;    // 10X más activos (era 2000)
		snowStorm.animationInterval = 1;     // 2.5X más rápido (era 4ms)
		snowStorm.useGPU = true;
		snowStorm.snowColor = '#ffffff';
		snowStorm.snowCharacter = '❄';
		snowStorm.snowStick = true;          // se apila abajo
		snowStorm.useMeltEffect = true;      // SE derrite después de acumular
		snowStorm.meltFrameCount = 500;      // ~15 capas antes de empezar a derretirse
		snowStorm.useTwinkleEffect = true;
		snowStorm.vMaxX = 12;                // viento EXTREMO lateral
		snowStorm.vMaxY = 12;                // caída EXTREMA vertical
		snowStorm.flakeWidth = 30;           // copos grandes
		snowStorm.flakeHeight = 30;
		snowStorm.zIndex = 9999;
		snowStorm.freezeOnBlur = true;
		snowStorm.followMouse = true;
		snowStorm.flakeLeftOffset = 0;
		snowStorm.flakeRightOffset = 0;
		snowStorm.flakeBottom = null;
		snowStorm.targetElement = document.body;

		// Turbulencia vertical e horizontal intensa
		const originalMove = snowStorm.move;
		snowStorm.move = function() {
			originalMove.call(this);
			this.flakes.forEach(f => {
				if (f.active === 1) {
					f.y += Math.sin(Date.now() * 0.003 + f.x * 0.03) * 1.5;
					f.x += Math.cos(Date.now() * 0.002 + f.y * 0.02) * 1.2;
				}
			});
		};

		if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			snowStorm.start();
		}
	}
})();