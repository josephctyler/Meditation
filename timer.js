const byId = id => document.getElementById(id)
const duration = 10000
let remaining = duration
let deadline = 0
let interval = null
let lock
let audio
let tone

function render() {
  byId('time').textContent = '00:' + String(Math.ceil(remaining / 1000)).padStart(2, '0')
  byId('start').disabled = interval !== null
  byId('pause').disabled = interval === null
}

async function keepAwake(run) {
  if (!navigator.wakeLock) return
  try {
    const sentinel = await navigator.wakeLock.request('screen')
    if (interval !== run || document.hidden) {
      await sentinel.release()
      return
    }
    lock = sentinel
    byId('wake').textContent = 'Active'
    sentinel.onrelease = () => {
      if (lock === sentinel) byId('wake').textContent = 'Released'
    }
  } catch {
    if (interval === run) byId('wake').textContent = 'Unavailable'
  }
}

function stop() {
  clearInterval(interval)
  interval = null
  lock?.release().catch(() => {})
  lock = null
  byId('wake').textContent = navigator.wakeLock ? 'Idle' : 'Unsupported'
  tone?.disconnect()
  tone = null
  render()
}

function reset() {
  remaining = duration
  stop()
}

function chime() {
  if (audio?.state !== 'running') {
    byId('warning').textContent = 'Sound unavailable. Tap Start to retry.'
    return
  }
  const now = audio.currentTime
  tone = audio.createOscillator()
  tone.frequency.value = 660
  const volume = audio.createGain()
  volume.gain.setValueAtTime(0, now)
  volume.gain.linearRampToValueAtTime(0.28, now + 0.015)
  volume.gain.exponentialRampToValueAtTime(0.0001, now + 1.6)
  tone.connect(volume).connect(audio.destination)
  tone.start()
  tone.stop(now + 1.6)
}

function tick() {
  if (document.hidden) return reset()
  remaining = Math.max(0, deadline - performance.now())
  if (remaining > 0) return render()
  stop()
  chime()
}

byId('start').onclick = () => {
  if (document.hidden || interval !== null) return
  tone?.disconnect()
  byId('warning').textContent = ''
  // Unlock audio within the tap, before the countdown finishes.
  try {
    audio ??= new AudioContext()
    audio.resume().catch(() => { byId('warning').textContent = 'Sound unavailable.' })
  } catch {
    byId('warning').textContent = 'Sound unavailable.'
  }
  if (!remaining) remaining = duration
  deadline = performance.now() + remaining
  interval = setInterval(tick, 100)
  render()
  keepAwake(interval)
}
byId('pause').onclick = () => {
  remaining = Math.max(0, deadline - performance.now())
  stop()
}
byId('reset').onclick = reset
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (interval !== null || tone)) reset()
})
window.addEventListener('pagehide', reset)
reset()

byId('mode').textContent = navigator.standalone ||
  matchMedia('(display-mode: standalone)').matches ? 'Yes' : 'No'

async function setupOffline() {
  const status = byId('offline')
  function checkCache() {
    const worker = navigator.serviceWorker.controller
    if (!worker) return
    const channel = new MessageChannel()
    channel.port1.onmessage = event => {
      status.textContent = event.data ? 'Ready' : 'Incomplete'
      channel.port1.close()
    }
    worker.postMessage('check', [channel.port2])
  }
  setTimeout(() => {
    if (status.textContent === 'Checking…') status.textContent = 'Reconnect and reload'
  }, 15000)
  try {
    navigator.serviceWorker.addEventListener('controllerchange', checkCache)
    await navigator.serviceWorker.register('./sw.js')
    checkCache()
  } catch {
    status.textContent = 'Unavailable'
  }
}
setupOffline()
