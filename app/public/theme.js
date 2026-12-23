// Runs before the first paint, so a saved theme never flashes. Kept out of index.html so the page allows no inline scripts.
(() => {
  let theme = window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  try {
    const saved = localStorage.getItem('email-to-order-theme')
    if (saved === 'light' || saved === 'dark') theme = saved
  } catch { /* Use the system theme when storage is unavailable. */ }
  document.documentElement.dataset.theme = theme
})()
