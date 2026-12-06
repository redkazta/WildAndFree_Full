// Nieve INTENSA usando Snowstorm — llena toda la pantalla, sube y baja
(function initSnowstorm(attempts = 0) {
	if (typeof snowStorm === 'undefined') {
		if (attempts < 100) {
			setTimeout(() => initSnowstorm(attempts + 1), 100);
		}
		return;
	}
	if (document.body.classList.contains('xmas-theme')) {
		snowStorm.excludeMobile = false;
		snowStorm.flakesMax = 400;           // 20x más copos (era 180)
		snowStorm.flakesMaxActive = 350;     // 20x más activos (era 150)
		snowStorm.animationInterval = 10;    // 3x más rápido (era 30)
		snowStorm.useGPU = true;
		snowStorm.snowColor = '#ffffff';
		snowStorm.snowCharacter = '❄';       // Copos bonitos
		snowStorm.snowStick = false;
		snowStorm.useMeltEffect = false;
		snowStorm.useTwinkleEffect = true;
		snowStorm.vMaxX = 5;                 // Más viento lateral
		snowStorm.vMaxY = 5;                 // Velocidad vertical variable
		snowStorm.flakeWidth = 20;
		snowStorm.flakeHeight = 20;
		snowStorm.zIndex = 9999;
		snowStorm.freezeOnBlur = true;
		snowStorm.followMouse = true;        // Siguen el ratón sutilmente
		snowStorm.flakeLeftOffset = 0;
		snowStorm.flakeRightOffset = 0;
		snowStorm.flakeBottom = null;
		snowStorm.targetElement = document.body;

		// Añadir variación de "sube y baja" (turbulencia)
		const originalMove = snowStorm.move;
		snowStorm.move = function() {
			originalMove.call(this);
			// Añadir oscilación vertical a cada copo
			this.flakes.forEach(f => {
				if (f.active === 1) {
					f.y += Math.sin(Date.now() * 0.001 + f.x * 0.01) * 0.5;
				}
			});
		};

		if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			snowStorm.start();
		}
	}
})();