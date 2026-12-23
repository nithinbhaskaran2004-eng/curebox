;(function () {
  try {
    var saved = localStorage.getItem('curebox-theme')
    var dark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
    document.documentElement.dataset.theme = saved === 'dark' || saved === 'light' ? saved : dark ? 'dark' : 'light'
  } catch (error) {
    document.documentElement.dataset.theme = 'light'
  }
})()
