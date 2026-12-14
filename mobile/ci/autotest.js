// CI only (added to the build when NEBULA_AUTOTEST=1): inside the iOS Simulator,
// search NetEase for a song, play the first result, and log what the player did.
// Capacitor forwards console.log to the app's stdout, which the workflow captures.
(function () {
  const log = (...a) => console.log('[autotest] ' + a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '))
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  window.addEventListener('error', (e) => log('page error:', e.message))
  window.addEventListener('unhandledrejection', (e) => log('unhandled rejection:', String(e.reason?.message || e.reason)))
  async function run() {
    await wait(5000)
    log('native platform:', !!window.Capacitor?.isNativePlatform?.(), 'body:', document.body.className)
    const input = document.getElementById('search-input')
    input.focus()
    input.value = '晴天 周杰伦'
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    let items = []
    for (let i = 0; i < 30 && !items.length; i++) { await wait(500); items = [...document.querySelectorAll('#playlist-wrap .song-item')] }
    log('search results:', items.length, items.slice(0, 3).map((el) => el.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)))
    if (!items.length) { log('RESULT search-failed'); return }
    // iOS ignores focus() without a tap, so open the results sheet the way a tap on
    // the search field would.
    input.blur()
    document.body.classList.add('phone-browse')
    log('SHOT results')
    await wait(60000)            // the workflow screenshots the open sheet in this minute
    items[0].click()
    await wait(12000)
    const audios = [...document.querySelectorAll('audio')]
    const a = audios.find((x) => !x.paused) || audios[0]
    log('audio:', { src: (a?.currentSrc || '').slice(0, 60), paused: a?.paused, time: a?.currentTime, readyState: a?.readyState, error: a?.error?.code || null })
    log('title:', document.getElementById('bar-title')?.textContent, '| quality:', document.getElementById('quality-badge')?.textContent)
    log('lyric lines:', document.querySelectorAll('.lyric-line').length, '| toast:', document.getElementById('toast')?.textContent)
    log('RESULT ' + (a && !a.paused && a.currentTime > 1 ? 'playing' : 'not-playing'))
  }
  if (document.readyState === 'complete') run(); else window.addEventListener('load', run)
})()
