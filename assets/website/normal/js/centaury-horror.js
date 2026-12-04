// Centaury "666" page glitches. Loaded after centaury.js.

// The window title keeps filling up with sixes.
var titleBase = document.title;
setInterval(function () {
	document.title = Math.random() < 0.5 ? titleBase : '666666666666666666';
}, 1400);

// Hovering a link briefly turns its text into sixes, then puts it back.
function sixify(el) {
	if (el.getAttribute('data-orig') !== null) return;
	var orig = el.innerHTML;
	el.setAttribute('data-orig', orig);
	el.innerHTML = el.textContent.replace(/[A-Za-z0-9]/g, '6');
	setTimeout(function () {
		el.innerHTML = orig;
		el.removeAttribute('data-orig');
	}, 260);
}

// Every few seconds one random image hides for a frame or a table row tears sideways.
function glitchTick() {
	var imgs = document.getElementsByTagName('img');
	var rows = document.querySelectorAll('body > table > tbody > tr');
	var pick;
	if (Math.random() < 0.5 && imgs.length) {
		pick = imgs[Math.floor(Math.random() * imgs.length)];
		pick.className += ' flicker';
		setTimeout(function () { pick.className = pick.className.replace(' flicker', ''); }, 90);
	} else if (rows.length) {
		pick = rows[Math.floor(Math.random() * rows.length)];
		pick.className += ' tear';
		setTimeout(function () { pick.className = pick.className.replace(' tear', ''); }, 120);
	}
	setTimeout(glitchTick, 1500 + Math.random() * 4000);
}

window.onload = function () {
	var links = document.getElementsByTagName('a');
	for (var i = 0; i < links.length; i++) {
		links[i].onmouseover = function () { sixify(this); };
	}
	setTimeout(glitchTick, 2000);
};
