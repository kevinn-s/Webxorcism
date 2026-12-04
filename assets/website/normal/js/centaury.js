// Centaury site scripts

// Clears a text box's default prompt on focus and restores it on blur.
function clearDefault(el, txt) { if (el.value == txt) { el.value = ''; el.style.color = '#000000'; } }
function restoreDefault(el, txt) { if (el.value == '') { el.value = txt; el.style.color = '#555555'; } }

// Static site: forms have no back end yet, so block submission.
function noSubmit() { return false; }
