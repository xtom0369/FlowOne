/**
 * Zero-dependency Web Audio API harmonic synthesizer for subtle zen chimes.
 */
let sharedCtx: AudioContext | null = null

function getCtx(): AudioContext | null {
  try {
    if (!sharedCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      sharedCtx = new AudioCtx()
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume()
    }
    return sharedCtx
  } catch {
    return null
  }
}

function playTone(freq: number, startOffset: number, duration: number, peakGain = 0.08): void {
  const ctx = getCtx()
  if (!ctx) return
  const now = ctx.currentTime + startOffset
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'sine'
  osc.frequency.setValueAtTime(freq, now)

  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.025)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)

  osc.connect(gain)
  gain.connect(ctx.destination)

  osc.start(now)
  osc.stop(now + duration + 0.02)
}

export function playStartFlowChime(): void {
  playTone(523.25, 0, 0.55, 0.065) // C5
  playTone(659.25, 0.12, 0.75, 0.055) // E5
}

export function playOvertimeGentleChime(): void {
  // Whisper-soft single harmonic so we never startle someone in deep flow
  playTone(587.33, 0, 0.9, 0.04) // D5
  playTone(880.0, 0.16, 1.2, 0.035) // A5
}

export function playCompletionChime(): void {
  playTone(523.25, 0, 0.65, 0.075) // C5
  playTone(659.25, 0.14, 0.75, 0.075) // E5
  playTone(783.99, 0.28, 1.1, 0.085) // G5
  playTone(1046.5, 0.44, 1.4, 0.065) // C6
}

export function playSubtleTick(): void {
  playTone(880, 0, 0.11, 0.03)
}
