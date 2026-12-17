// Design OS: applies a visitor's light or dark choice (ColorModeToggle) before the page paints.
try {
  var mode = localStorage.getItem('designos-color-mode')
  if (mode === 'light' || mode === 'dark') document.documentElement.dataset.colorMode = mode
} catch {}
