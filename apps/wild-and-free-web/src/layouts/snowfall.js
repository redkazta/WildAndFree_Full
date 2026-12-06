// Nieve sutil usando Snowstorm (vanilla JS) — solo se activa si body tiene .xmas-theme
(function initSnowstorm(attempts = 0) {
	if (typeof snowStorm === 'undefined') {
		if (attempts < 100) {
			setTimeout(() => initSnowstorm(attempts + 1), 100);
		}
		return;
	}
	if (document.body.classList.contains('xmas-theme')) {
		snowStorm.excludeMobile = false;
		snowStorm.flakesMax = 60;
		snowStorm.flakesMaxActive = 40;
		snowStorm.animationInterval = 40;
		snowStorm.useGPU = true;
		snowStorm.snowColor = '#ffffff';
		snowStorm.snowCharacter = '•';
		snowStorm.snowStick = false;
		snowStorm.useMeltEffect = false;
		snowStorm.useTwinkleEffect = true;
		snowStorm.vMaxX = 2;
		snowStorm.vMaxY = 2;
		snowStorm.flakeWidth = 6;
		snowStorm.flakeHeight = 6;
		snowStorm.zIndex = 9999;
		snowStorm.freezeOnBlur = true;
		snowStorm.followMouse = false;
		snowStorm.flakeLeftOffset = 0;
		snowStorm.flakeRightOffset = 0;
		snowStorm.flakeBottom = null;
		snowStorm.targetElement = document.body;

		if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			snowStorm.start();
		}
	}
})();