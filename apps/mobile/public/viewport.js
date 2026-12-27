/* Safari doesn't shrink the page when the keyboard opens. Follow the visible height ourselves. */
(function () {
  var v = window.visualViewport;
  if (!v) return;
  function fit() {
    // A pinch zoom also changes the visual viewport; only the keyboard and toolbars count.
    if (Math.abs(v.scale - 1) > 0.01) return;
    document.documentElement.style.setProperty('--app-height', Math.round(v.height) + 'px');
    window.scrollTo(0, 0);
  }
  v.addEventListener('resize', fit);
  v.addEventListener('scroll', fit);
  fit();
})();
