// Nieve 5X RÁPIDA y AGRESIVA — saturadísima, se apila y NO derrite (para probar stacking)
(function initSnowstorm(attempts = 0) {
	if (typeof snowStorm === 'undefined') {
		if (attempts < 100) {
			setTimeout(() => initSnowstorm(attempts + 1), 100);
		}
		return;
	}
	console.log('[XMAS] Snowstorm loaded, starting...');
	if (document.body.classList.contains('xmas-theme')) {
		snowStorm.excludeMobile = false;
		snowStorm.flakesMax = 2200;
		snowStorm.flakesMaxActive = 2000;
		snowStorm.animationInterval = 4;
		snowStorm.useGPU = true;
		snowStorm.snowColor = '#ffffff';
		snowStorm.snowCharacter = '❄';
		snowStorm.snowStick = true;          // se apila abajo
		snowStorm.useMeltEffect = false;     // NO derrite = se acumula infinito
		snowStorm.useTwinkleEffect = true;
		snowStorm.vMaxX = 10;
		snowStorm.vMaxY = 10;
		snowStorm.flakeWidth = 25;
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
					f.y += Math.sin(Date.now() * 0.002 + f.x * 0.02) * 1.2;
					f.x += Math.cos(Date.now() * 0.001 + f.y * 0.01) * 0.8;
				}
			});
		};

		if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			snowStorm.start();
			console.log('[XMAS] Snowstorm started');
		}
	}
})();