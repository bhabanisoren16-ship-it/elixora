// Lock viewport height to physical screen size once to prevent address bar collapse zoom
try {
  var h = Math.max(window.innerHeight, (window.screen && window.screen.height) || 0);
  if (h > 0) {
    document.documentElement.style.setProperty('--locked-screen-height', h + 'px');
  }
} catch (e) {}

// Force manual scroll restoration so refreshing never jumps to #register or any section
if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
}
try {
  var hash = window.location.hash;
  if (hash && hash !== '#admin' && hash.indexOf('senior') === -1) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
} catch (e) {}
window.scrollTo(0, 0);
