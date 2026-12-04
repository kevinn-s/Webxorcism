(function () {
	var playButton = document.getElementById('play-button');
	var playerStatus = document.getElementById('player-status');
	var searchForm = document.getElementById('archive-search');
	var searchInput = document.getElementById('search-input');
	var searchStatus = document.getElementById('search-status');
	var messageForm = document.getElementById('message-form');
	var messageInput = document.getElementById('message-input');
	var messageStatus = document.getElementById('message-status');

	playButton.addEventListener('click', function () {
		var playing = playButton.getAttribute('aria-pressed') === 'true';
		playButton.setAttribute('aria-pressed', String(!playing));
		playButton.textContent = playing ? 'Play' : 'Stop';
		playerStatus.textContent = playing ? '00:06 / ??:??' : '00:00 / ??:??';
	});

	searchForm.addEventListener('submit', function (event) {
		event.preventDefault();
		var query = searchInput.value.replace(/^\s+|\s+$/g, '');
		searchStatus.textContent = query ? 'No clean files match: ' + query : 'Type a file name before searching.';
		searchInput.focus();
	});

	messageForm.addEventListener('submit', function (event) {
		event.preventDefault();
		if (!messageInput.value.replace(/^\s+|\s+$/g, '')) {
			messageStatus.textContent = 'The archive needs a message first.';
			messageInput.focus();
			return;
		}
		messageStatus.textContent = 'Message copied. The archive did not reply.';
		messageForm.reset();
	});
})();
