import { useSettings } from '../composables/useSettings.js'

const { settings } = useSettings()

let ctx = null
function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  return ctx
}

function tone(freq, startOffset, duration, type = 'sine', gainPeak = 0.18) {
  const ac = getCtx()
  if (!ac) return
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  const t0 = ac.currentTime + startOffset
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
  osc.connect(gain)
  gain.connect(ac.destination)
  osc.start(t0)
  osc.stop(t0 + duration + 0.02)
}

export function playTick() {
  if (!settings.general.sound) return
  tone(880 + Math.random() * 220, 0, 0.045, 'triangle', 0.07)
}

export function playClick() {
  if (!settings.general.sound) return
  tone(620, 0, 0.05, 'sine', 0.08)
}

export function playWin() {
  if (!settings.general.sound) return
  ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.09, 0.32, 'sine', 0.16))
}

export function playScore(up = true) {
  if (!settings.general.sound) return
  if (up) {
    tone(587.33, 0, 0.14, 'triangle', 0.14)
    tone(880, 0.08, 0.24, 'triangle', 0.16)
  } else {
    tone(420, 0, 0.14, 'sine', 0.12)
    tone(320, 0.1, 0.2, 'sine', 0.12)
  }
}

export function playChime(repeat = 3) {
  if (!settings.general.sound) return
  const notes = [880, 783.99, 659.25, 523.25]
  for (let r = 0; r < repeat; r++) {
    notes.forEach((f, i) => tone(f, r * 1.6 + i * 0.28, 0.9, 'sine', 0.22))
  }
}

export function speak(text, { interrupt = true } = {}) {
  if (!('speechSynthesis' in window) || !text) return false
  try {
    if (interrupt) window.speechSynthesis.cancel()
    const clean = String(text)
      .replace(/[`#*~_>]/g, '')
      .replace(/\[(.*?)\]\(.*?\)/g, '$1')
      .replace(/[①-⑳]/g, (m) => m.charCodeAt(0) - 0x2460 + 1 + '、')
      .slice(0, 1200)
    const u = new SpeechSynthesisUtterance(clean)
    u.lang = 'zh-CN'
    u.rate = 1.05
    u.pitch = 1
    const voices = window.speechSynthesis.getVoices() || []
    const zh = voices.find((v) => /zh[-_]CN/i.test(v.lang) && /Ting|Xiaoxiao|Yaoyao|Huihui|Kangkang|Microsoft|Google/i.test(v.name))
      || voices.find((v) => /^zh/i.test(v.lang))
    if (zh) u.voice = zh
    window.speechSynthesis.speak(u)
    return true
  } catch {
    return false
  }
}

export function cancelSpeech() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
}

export function unlockAudio() {
  try { getCtx() } catch {}
}
