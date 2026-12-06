// Nieve EXTREMA usando Snowstorm — acumula capa abajo con copos reales que caen
(function initSnowstorm(attempts = 0) {
	if (typeof snowStorm === 'undefined') {
		if (attempts < 100) {
			setTimeout(() => initSnowstorm(attempts + 1), 100);
		}
		return;
	}
	if (document.body.classList.contains('xmas-theme')) {
		snowStorm.excludeMobile = false;
		snowStorm.flakesMax = 1400;          // 3.5x más copos
		snowStorm.flakesMaxActive = 1200;    // 3.5x más activos
		snowStorm.animationInterval = 8;     // más rápido aún
		snowStorm.useGPU = true;
		snowStorm.snowColor = '#ffffff';
		snowStorm.snowCharacter = '❄';
		snowStorm.snowStick = true;          // ACUMULA nieve abajo (flakes reales)
		snowStorm.useMeltEffect = false;     // NO se derriten = capa crece de verdad
		snowStorm.useTwinkleEffect = true;
		snowStorm.vMaxX = 6;
		snowStorm.vMaxY = 6;
		snowStorm.flakeWidth = 20;
		snowStorm.flakeHeight = 20;
		snowStorm.zIndex = 9999;
		snowStorm.freezeOnBlur = true;
		snowStorm.followMouse = true;
		snowStorm.flakeLeftOffset = 0;
		snowStorm.flakeRightOffset = 0;
		snowStorm.flakeBottom = null;        // se pega al fondo de la ventana
		snowStorm.targetElement = document.body;

		// Turbulencia vertical (sube y baja)
		const originalMove = snowStorm.move;
		snowStorm.move = function() {
			originalMove.call(this);
			this.flakes.forEach(f => {
				if (f.active === 1) {
					f.y += Math.sin(Date.now() * 0.001 + f.x * 0.01) * 0.6;
				}
			});
		};

		if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			snowStorm.start();
		}
	}
})();