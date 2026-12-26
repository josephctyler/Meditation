'use strict'
const $ = id => document.getElementById(id)
const pad = n => String(n).padStart(2, '0')
const bells = { none: 'None', temple: 'Temple bell', chime: 'Soft chime', 'listen-193022': 'Small Tibetan bowl' }
const durations = {}
for (let minutes = 5; minutes <= 60; minutes += 5) durations[minutes] = minutes + ' min'
const fields = {
  duration: ['Meditation time', 20, durations],
  prep: ['Preparation', '10', { 0: '0 sec', 10: '10 sec' }],
  interval: ['Intervals', '0', { 0: 'None', 5: '5 min', 10: '10 min', 15: '15 min', 20: '20 min', 30: '30 min' }],
  prepBell: ['Preparation bell', 'listen-193022', bells],
  sessionBell: ['Start & intervals', 'chime', bells],
  closing: ['Closing bell', 'temple', bells],
  appearance: ['Appearance', 'system', { system: 'System', light: 'Light', dark: 'Dark' }]
}
let saved
try { saved = JSON.parse(localStorage.getItem('meditation')) } catch {}
// Keep existing sound choices after splitting the cues by phase.
if (saved && typeof saved === 'object') {
  saved.prepBell ??= saved.opening
  saved.sessionBell ??= saved.middle
  for (const key of ['prepBell', 'sessionBell', 'closing']) {
    if (['bowl', 'gong'].includes(saved[key])) saved[key] = 'listen-193022'
  }
}
const prefs = {}
function save() {
  try { localStorage.setItem('meditation', JSON.stringify(prefs)) } catch {}
}

const systemDark = matchMedia('(prefers-color-scheme: dark)')
function theme() {
  const dark = prefs.appearance === 'dark' || (prefs.appearance === 'system' && systemDark.matches)
  document.documentElement.classList.toggle('dark', dark)
  document.querySelector('[name=theme-color]').content = dark ? '#000000' : '#ffffff'
}
let expanded
function collapse() {
  if (!expanded) return
  const button = expanded
  expanded = null
  button.setAttribute('aria-expanded', 'false')
  button.nextElementSibling.close()
  button.focus({ preventScroll: true })
}

// Keep the selected line anchored to the value. Scroll inside the list
// only where the safe area cuts off choices above or below it.
function positionChoices() {
  if (!expanded) return
  const panel = expanded.nextElementSibling
  const list = panel.firstElementChild
  const selected = list.querySelector('[aria-pressed=true]')
  const anchor = expanded.lastElementChild.getBoundingClientRect()
  const bounds = $('settings').getBoundingClientRect()
  const center = (anchor.top + anchor.bottom) / 2
  panel.style.height = 'auto'
  const offset = selected.offsetTop + selected.offsetHeight / 2
  const top = Math.max(bounds.top + 6, center - offset)
  const bottom = Math.min(bounds.bottom - 6, center - offset + list.offsetHeight)
  panel.style.right = (document.documentElement.clientWidth - anchor.right - 8) + 'px'
  panel.style.top = top + 'px'
  panel.style.height = (bottom - top) + 'px'
  list.scrollTop = top - center + offset
  panel.style.setProperty('--origin', (center - top) + 'px')
  list.onscroll()
}
window.addEventListener('resize', positionChoices)

function showValue(button, value) {
  const options = button.nextElementSibling.querySelectorAll('button')
  for (const option of options) {
    const selected = option.value === String(value)
    option.setAttribute('aria-pressed', selected)
    if (selected) button.lastElementChild.textContent = option.textContent
  }
}

for (const [key, [label, fallback, options]] of Object.entries(fields)) {
  const id = key === 'duration' ? 'sessionLength' : key
  const field = document.createElement('div')
  field.className = 'field'
  field.innerHTML = `<button class="row" id="${id}" aria-haspopup="dialog" aria-expanded="false" aria-controls="${id}-list">
    <span>${label}</span><span class="value"></span>
  </button>
  <dialog class="choices" id="${id}-list" aria-label="${label}"><div></div></dialog>`
  const group = options === bells ? 'soundRows' : key === 'appearance' ? 'appearanceRow' : 'rows'
  $(group).append(field)
  const button = $(id)
  const panel = button.nextElementSibling
  const value = saved?.[key]
  const valid = typeof value === typeof fallback && Object.keys(options).includes(String(value))
  prefs[key] = valid ? value : fallback

  const list = panel.firstElementChild
  list.onscroll = () => {
    panel.classList.toggle('above', list.scrollTop > 1)
    panel.classList.toggle('below', list.scrollHeight - list.scrollTop > list.clientHeight + 1)
  }
  button.onclick = () => {
    expanded = button
    button.setAttribute('aria-expanded', 'true')
    panel.showModal()
    positionChoices()
    list.querySelector('[aria-pressed=true]').focus({ preventScroll: true })
  }
  panel.onclick = event => {
    if (event.target === panel) collapse()
  }
  panel.oncancel = event => {
    event.preventDefault()
    collapse()
  }
  for (const [value, name] of Object.entries(options)) {
    const option = document.createElement('button')
    option.textContent = name
    option.value = value
    panel.firstElementChild.append(option)
    option.onclick = () => {
      silence()
      prefs[key] = key === 'duration' ? Number(value) : value
      if (options === bells && value !== 'none') {
        unlock()
        strike(value)
      }
      showValue(button, value)
      collapse()
      if (key === 'prep') updatePrepBell()
      save()
      theme()
    }
  }
  showValue(button, prefs[key])
}

function updatePrepBell() {
  $('prepBell').parentElement.hidden = prefs.prep === '0'
}
updatePrepBell()

function showSounds(open) {
  $('soundToggle').setAttribute('aria-expanded', open)
  $('soundPanel').inert = !open
}
$('soundToggle').onclick = () => showSounds($('soundPanel').inert)

// Copy only the public installation URL, even from a local or offline launch.
const shareLink = $('shareLink')
shareLink.value = 'https://josephctyler.github.io/Meditation/'
let copyTimeout
function resetShare() {
  clearTimeout(copyTimeout)
  shareLink.hidden = true
  $('copyStatus').textContent = 'Copy link'
}
$('share').onclick = async () => {
  resetShare()
  try {
    await navigator.clipboard.writeText(shareLink.value)
    $('copyStatus').textContent = 'Copied'
    copyTimeout = setTimeout(resetShare, 2000)
  } catch {
    // Allow manual copying if the browser blocks clipboard access.
    if (state !== 'settings') return
    $('copyStatus').textContent = 'Copy manually'
    shareLink.hidden = false
    shareLink.focus()
    shareLink.select()
  }
}

// Resume during the tap and prime the output before any delayed strikes.
let context, source, playback = 0
const buffers = new Map()
function unlock() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback'
  } catch {}
  try {
    context ??= new AudioContext()
    context.resume().catch(() => {})
    const silent = context.createBufferSource()
    silent.buffer = context.createBuffer(1, 1, context.sampleRate)
    silent.connect(context.destination)
    silent.start()
  } catch {}
}
function silence() {
  playback++
  if (source) {
    source.onended = null
    source.stop()
    source.disconnect()
    source = null
  }
}
function buffer(name) {
  if (!buffers.has(name)) {
    buffers.set(name, fetch('./' + name + '.wav')
      .then(response => response.arrayBuffer()).then(bytes => context.decodeAudioData(bytes))
      .catch(() => { buffers.delete(name); return null }))
  }
  return buffers.get(name)
}
async function strike(name, done) {
  silence()
  const ticket = playback
  if (!context || name === 'none') return done?.()
  if (context.state !== 'running') context.resume().catch(() => {})
  const sound = await buffer(name)
  if (ticket !== playback || document.hidden) return
  if (!sound) return done?.()
  source = context.createBufferSource()
  source.buffer = sound
  // The long bowl tail should fade smoothly before the second strike.
  if (phase === 'preparing' && sound.duration > Number(prefs.prep)) {
    const gain = context.createGain()
    const end = context.currentTime + Math.max(0, deadline - performance.now()) / 1000
    gain.gain.setValueAtTime(1, Math.max(context.currentTime, end - 1))
    gain.gain.linearRampToValueAtTime(0, end)
    source.connect(gain).connect(context.destination)
  } else {
    source.connect(context.destination)
  }
  source.onended = () => {
    if (ticket !== playback) return
    source = null
    done?.()
  }
  source.start()
}

// One monotonic deadline per phase. Pausing stores the exact unspent time.
let state, phase, deadline, left, pulse, nextBell, lock, lockRequest = 0
let lastSecond, finishDelay
const active = () => state === 'preparing' || state === 'meditating'
async function wake() {
  const ticket = ++lockRequest
  if (!active()) {
    lock?.release().catch(() => {})
    lock = null
  } else if (!lock && navigator.wakeLock) {
    try {
      const held = await navigator.wakeLock.request('screen')
      if (ticket !== lockRequest || document.hidden) return await held.release()
      lock = held
      held.onrelease = () => { if (lock === held) lock = null }
    } catch {}
  }
}
function enter(next) {
  clearInterval(pulse)
  clearTimeout(finishDelay)
  lastSecond = null
  state = document.body.dataset.state = next
  const ready = state === 'ready'
  const paused = state === 'paused'
  if (state === 'settings') {
    resetShare()
    showSounds(false)
  } else collapse()
  $('settings').hidden = state !== 'settings'
  document.querySelector('main').hidden = state === 'settings'
  $('gear').disabled = !ready && !paused
  $('gear').setAttribute('aria-label', paused ? 'End session and open settings' : 'Settings')
  $('start').disabled = $('duration').disabled = !ready
  if (!ready) $('increase').disabled = $('decrease').disabled = true
  $('exit').disabled = !paused
  $('surface').hidden = ready || state === 'settings' || state === 'starting'
  $('dial').classList.toggle('clock', phase === 'preparing' || phase === 'meditating')
  if (active()) pulse = setInterval(tick, 100)
  wake()
}
function endSession(destination) {
  silence()
  phase = null
  enter(destination)
  theme()
}
function home() {
  endSession('ready')
  showDuration()
}
async function start() {
  if (state !== 'ready' || document.hidden) return
  if (!reduced.matches) {
    $('start').animate([
      { transform: getComputedStyle($('start')).transform, opacity: 1 },
      { transform: 'scale(.9)', backgroundColor: 'var(--pause)', opacity: 1, offset: .25 },
      { transform: 'scale(1.08)', backgroundColor: 'transparent', opacity: 0 }
    ], { duration: 270, easing: 'ease-out' })
  }
  unlock()
  for (const key of ['prepBell', 'sessionBell', 'closing']) {
    if (context && prefs[key] !== 'none') buffer(prefs[key])
  }
  if (!+prefs.prep) return meditate()
  // Prime the audio on the tap, then give preparation its own full ten seconds.
  const ticket = playback
  phase = 'preparing'
  $('count').textContent = ''
  enter('starting')
  const transitions = [$('minutes'), $('seconds'), $('start')].flatMap(el => el.getAnimations())
  // The animation runs inside the one-second lead-in, even with reduced motion.
  const leadIn = new Promise(resolve => setTimeout(resolve, 1000))
  await Promise.allSettled([leadIn, ...transitions.map(animation => animation.finished)])
  if (ticket !== playback || state !== 'starting' || document.hidden) return
  deadline = performance.now() + Number(prefs.prep) * 1000
  enter(phase)
  tick()
  strike(prefs.prepBell)
}
function meditate() {
  phase = 'meditating'
  nextBell = +prefs.interval * 60000 || Infinity
  deadline = performance.now() + prefs.duration * 60000
  enter(phase)
  tick()
  strike(prefs.sessionBell)
}
function tick() {
  if (!active()) return
  if (document.hidden) return home()
  left = Math.max(0, deadline - performance.now())
  const seconds = Math.ceil(left / 1000)
  if (seconds === lastSecond) return
  lastSecond = seconds
  if (phase === 'preparing') {
    if (!left) return meditate()
    $('count').textContent = String(seconds)
    $('surface').ariaLabel = 'Pause preparation, ' + seconds + ' seconds'
    return
  }
  const minutes = Math.floor(seconds / 60)
  $('minutes').textContent = prefs.duration === 5 ? minutes : pad(minutes)
  $('seconds').textContent = ':' + pad(seconds % 60)
  $('surface').ariaLabel = 'Pause, ' + minutes + ' minutes ' + seconds % 60 + ' seconds'
  if (!left) {
    enter('completed')
    $('surface').ariaLabel = 'Finish'
    if (prefs.closing === 'none') {
      finishDelay = setTimeout(home, 500)
    } else {
      // Recover if an interrupted audio device never sends an ended event.
      finishDelay = setTimeout(home, 15000)
      strike(prefs.closing, home)
    }
    return
  }
  const elapsed = prefs.duration * 60000 - left
  if (elapsed >= nextBell) {
    const period = +prefs.interval * 60000
    nextBell = (Math.floor(elapsed / period) + 1) * period
    strike(prefs.sessionBell)
  }
}
$('surface').onclick = () => {
  if (state === 'completed') return home()
  if (state === 'paused') return resume()
  tick()
  if (!active()) return
  enter('paused')
  $('surface').ariaLabel = 'Resume'
}
function resume() {
  if (state !== 'paused' || document.hidden) return
  unlock()
  deadline = performance.now() + left
  enter(phase)
  tick()
}
$('start').onclick = start
$('exit').onclick = home
$('gear').onclick = () => { endSession('settings'); $('close').focus({preventScroll:true}) }
$('close').onclick = () => { home(); $('gear').focus({preventScroll:true}) }
document.onkeydown = event => {
  if (event.key !== 'Escape' || state !== 'settings') return
  if (!expanded) return $('close').click()
  event.preventDefault()
  collapse()
}
systemDark.onchange = () => { if (['ready','settings'].includes(state)) theme() }
document.addEventListener('visibilitychange', () => { if (document.hidden) home() })
window.addEventListener('pagehide', home)

// Keep the minutes on their baseline. Slide by half the width change.
const dial = $('dial')
const slider = $('duration')
function align() {
  const width = id => $(id).getBoundingClientRect().width
  const shift = (-width('seconds') + (prefs.duration === 5 ? width('minutes') : 0)) / 2
  dial.style.setProperty('--shift', shift + 'px')
}
function showDuration() {
  showValue($('sessionLength'), prefs.duration)
  slider.value = prefs.duration
  $('increase').disabled = prefs.duration >= 60
  $('decrease').disabled = prefs.duration <= 5
  slider.setAttribute('aria-valuetext', prefs.duration + ' minutes')
  $('minutes').textContent = prefs.duration
  dial.classList.toggle('single', prefs.duration === 5)
  $('seconds').textContent = ':00'
  align()
}
new ResizeObserver(align).observe($('readout'))
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function adjust(value) {
  const next = Math.max(5, Math.min(60, value))
  if (next === prefs.duration) return
  const offset = next > prefs.duration ? 7 : -7
  prefs.duration = next
  showDuration()
  save()
  if (!reduced.matches) $('minutes').animate(
    [{ translate: '0 ' + offset + 'px', opacity: .66 }, { translate: '0 0', opacity: 1 }],
    { duration: 140, easing: 'ease-out' })
}
// Preserve the native range for keyboard and assistive technology.
slider.oninput = () => adjust(+slider.value)
let anchor, dragged
for (const [id, step] of [['increase', 5], ['decrease', -5]]) {
  $(id).onclick = event => {
    if (state === 'ready' && (!dragged || event.detail === 0)) adjust(prefs.duration + step)
  }
}
dial.onpointerdown = event => {
  if (state !== 'ready' || !event.isPrimary || event.button !== 0) return
  event.preventDefault()
  dragged = false
  const target = event.target.closest('.hint') || dial
  target.setPointerCapture(event.pointerId)
  anchor = event.clientY
}
dial.onpointermove = event => {
  if (state !== 'ready' || !event.target.hasPointerCapture(event.pointerId)) return
  const steps = Math.trunc((anchor - event.clientY) / 30)
  if (steps) {
    dragged = true
    adjust(prefs.duration + 5 * steps)
    anchor -= steps * 30
  }
}
home()

const updateButton = $('update')
const updateStatus = $('updateStatus')
const release = updateStatus.textContent
const workers = navigator.serviceWorker
let currentWorker = workers?.controller
let pendingReload = false

if (location.hash === '#updated') {
  history.replaceState(null, '', location.pathname + location.search)
  $('gear').click()
  updateStatus.textContent = 'Updated · ' + release
  updateButton.scrollIntoView({ block: 'nearest' })
}

function applyUpdate() {
  // Never reload a meditation if the user left Settings during the download.
  if (state !== 'settings' || document.hidden) return
  updateStatus.textContent = 'Reloading…'
  history.replaceState(null, '', '#updated')
  location.reload()
}

if (workers) {
  workers.addEventListener('controllerchange', () => {
    if (currentWorker && workers.controller && workers.controller !== currentWorker) {
      pendingReload = true
      updateStatus.textContent = 'Tap to reload'
      if (updateButton.disabled) applyUpdate()
      updateButton.disabled = false
    }
    currentWorker = workers.controller
  })
  workers.register('./sw.js', { updateViaCache: 'none' }).catch(() => {})
} else updateButton.hidden = true

updateButton.onclick = async () => {
  if (pendingReload) return applyUpdate()
  if (!navigator.onLine) {
    updateStatus.textContent = 'Offline · ' + release
    return
  }
  updateButton.disabled = true
  updateStatus.textContent = 'Checking…'
  let expired = false
  const timeout = setTimeout(() => {
    expired = true
    updateButton.disabled = false
    if (!pendingReload) updateStatus.textContent = 'Timed out · Retry'
  }, 30000)
  try {
    const registration = await workers.register('./sw.js', { updateViaCache: 'none' })
    if (!registration.installing && !registration.waiting) await registration.update()
    if (expired || pendingReload) return
    const next = registration.installing || registration.waiting || registration.active
    if (!next) throw new Error('No worker')
    if (next.state !== 'activated') {
      updateStatus.textContent = 'Installing…'
      await new Promise((resolve, reject) => {
        function check() {
          if (next.state === 'redundant') reject()
          if (next.state === 'activated') resolve()
        }
        next.addEventListener('statechange', check)
        check()
      })
    }
    if (!expired && !pendingReload) updateStatus.textContent = 'Up to date · ' + release
  } catch {
    if (!expired && !pendingReload) updateStatus.textContent = navigator.onLine ? 'Failed · Retry' : 'Offline · ' + release
  } finally {
    clearTimeout(timeout)
    if (!expired) updateButton.disabled = false
  }
}
