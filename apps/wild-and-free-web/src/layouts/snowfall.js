// Nieve EXTREMA — saturadísima, se apila y se derrite lentamente
(function initSnowstorm(attempts = 0) {
	if (typeof snowStorm === 'undefined') {
		if (attempts < 100) {
			setTimeout(() => initSnowstorm(attempts + 1), 100);
		}
		return;
	}
	if (document.body.classList.contains('xmas-theme')) {
		snowStorm.excludeMobile = false;
		snowStorm.flakesMax = 5000;          // EXTREMO: más copos totales
		snowStorm.flakesMaxActive = 4000;    // EXTREMO: más activos simultáneos
		snowStorm.animationInterval = 10;    // 100fps — rápido pero estable
		snowStorm.useGPU = true;
		snowStorm.snowColor = '#ffffff';
		snowStorm.snowCharacter = '❄';
		snowStorm.snowStick = true;          // se apila abajo
		snowStorm.useMeltEffect = true;      // se derrite después de acumular
		snowStorm.meltFrameCount = 1500;      // ~45 capas antes de empezar a derretirse (1500 frames @ 10ms = 15s)
		snowStorm.useTwinkleEffect = true;
		snowStorm.vMaxX = 15;                // viento EXTREMO lateral
		snowStorm.vMaxY = 15;                // caída EXTREMA vertical
		snowStorm.flakeWidth = 30;           // copos grandes
		snowStorm.flakeHeight = 30;
		snowStorm.zIndex = 9999;
		snowStorm.freezeOnBlur = true;
		snowStorm.followMouse = true;
		snowStorm.flakeLeftOffset = 0;
		snowStorm.flakeRightOffset = 0;
		snowStorm.flakeBottom = null;
		snowStorm.targetElement = document.body;

		// Turbulencia vertical e horizontal EXTREMA
		const originalMove = snowStorm.move;
		snowStorm.move = function() {
			originalMove.call(this);
			this.flakes.forEach(f => {
				if (f.active === 1) {
					f.y += Math.sin(Date.now() * 0.003 + f.x * 0.03) * 2.5;
					f.x += Math.cos(Date.now() * 0.002 + f.y * 0.02) * 2.0;
				}
			});
		};

		if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			snowStorm.start();
		}
	}
})();