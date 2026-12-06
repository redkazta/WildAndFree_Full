// Nieve 10X RÁPIDA y AGRESIVA — saturadísima, se apila y NO derrite
(function initSnowstorm(attempts = 0) {
	if (typeof snowStorm === 'undefined') {
		if (attempts < 100) {
			setTimeout(() => initSnowstorm(attempts + 1), 100);
		}
		return;
	}
	if (document.body.classList.contains('xmas-theme')) {
		snowStorm.excludeMobile = false;
		snowStorm.flakesMax = 5000;          // 10X más copos (era 2200)
		snowStorm.flakesMaxActive = 4500;    // 10X más activos (era 2000)
		snowStorm.animationInterval = 2;     // 2X más rápido (era 4ms)
		snowStorm.useGPU = true;
		snowStorm.snowColor = '#ffffff';
		snowStorm.snowCharacter = '❄';
		snowStorm.snowStick = true;          // se apila abajo
		snowStorm.useMeltEffect = false;     // NO derrite = se acumula infinito
		snowStorm.useTwinkleEffect = true;
		snowStorm.vMaxX = 15;                // viento EXTREMO lateral
		snowStorm.vMaxY = 15;                // caída EXTREMA vertical
		snowStorm.flakeWidth = 30;           // copos más grandes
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
					// Oscilación vertical muy marcada
					f.y += Math.sin(Date.now() * 0.003 + f.x * 0.03) * 1.5;
					// Movimiento horizontal fuerte
					f.x += Math.cos(Date.now() * 0.002 + f.y * 0.02) * 1.2;
				}
			});
		};

		if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			snowStorm.start();
		}
	}
})();