// Inicializa snowflakes solo si el body tiene la clase xmas-theme
if (document.body.classList.contains('xmas-theme')) {
	new Snowflakes({
		color: '#ffffff',
		minSize: 2,
		maxSize: 5,
		newOn: 50,
		windSpeed: 0,
		flakeCount: 40,
		speed: 1,
		opacity: 0.4,
		zIndex: 9999,
		background: 'transparent'
	});
}
