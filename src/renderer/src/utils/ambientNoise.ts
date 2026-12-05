import type { AmbientSoundId } from '@shared/types'

/**
 * Multi-layered procedural Web Audio API ambient white noise engine.
 * Synthesizes 5 distinct ear-friendly focus soundscapes completely offline with near-zero CPU:
 *  - window-rain: Indoor-muffled rainfall + soft glass-pane raindrop patter + subtle wind gusts
 *  - white-noise: Studio-balanced ear-friendly white noise (modeled after Apple Background Sounds)
 *  - ocean-waves: Rhythmic surf with sweeping lowpass wave crests & slow tide modulation
 *  - forest-wind: Stereo wind swelling through pine canopy & leaf rustle
 *  - fireplace: Warm low hearth rumble + procedural stereo wood crackles & pops
 */

interface ActiveScene {
  id: AmbientSoundId
  masterGain: GainNode
  stopables: Array<{ stop: () => void }>
  nodes: AudioNode[]
}

function crossfadeLoopEdges(data: Float32Array, fadeLen = 4096): void {
  const len = data.length
  const n = Math.min(fadeLen, Math.floor(len / 4))
  for (let i = 0; i < n; i++) {
    const t = i / n
    const tailIdx = len - n + i
    data[tailIdx] = data[tailIdx] * (1 - t) + data[i] * t
  }
}

function createPinkNoiseBuffer(ctx: AudioContext, seconds = 10): AudioBuffer {
  const sr = ctx.sampleRate
  const len = sr * seconds
  const buf = ctx.createBuffer(2, len, sr)

  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch)
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1
      b0 = 0.99886 * b0 + white * 0.0555179
      b1 = 0.99332 * b1 + white * 0.0750759
      b2 = 0.96900 * b2 + white * 0.1538520
      b3 = 0.86650 * b3 + white * 0.3104856
      b4 = 0.55000 * b4 + white * 0.5329522
      b5 = -0.7616 * b5 - white * 0.0168980
      out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.048
      b6 = white * 0.115926
    }
    crossfadeLoopEdges(out)
  }
  return buf
}

function createBalancedWhiteBuffer(ctx: AudioContext, seconds = 8): AudioBuffer {
  const sr = ctx.sampleRate
  const len = sr * seconds
  const buf = ctx.createBuffer(2, len, sr)

  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch)
    let b0 = 0,
      b1 = 0,
      b2 = 0
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1
      b0 = 0.997 * b0 + white * 0.029
      b1 = 0.985 * b1 + white * 0.032
      b2 = 0.950 * b2 + white * 0.048
      const pinkPart = (b0 + b1 + b2) * 0.55
      out[i] = (pinkPart * 0.62 + white * 0.19) * 0.55
    }
    crossfadeLoopEdges(out)
  }
  return buf
}

function createRaindropsBuffer(ctx: AudioContext, seconds = 12): AudioBuffer {
  const sr = ctx.sampleRate
  const len = sr * seconds
  const buf = ctx.createBuffer(2, len, sr)
  const left = buf.getChannelData(0)
  const right = buf.getChannelData(1)

  // Scatter natural raindrop impacts on window glass (~14 droplets/sec)
  const dropCount = seconds * 15
  for (let d = 0; d < dropCount; d++) {
    const startIdx = Math.floor(Math.random() * (len - 900))
    const pan = Math.random() // 0 = left, 1 = right
    const amp = 0.08 + Math.random() * 0.24
    const decaySamples = Math.floor(sr * (0.004 + Math.random() * 0.011))
    const pitch = 900 + Math.random() * 2400

    for (let i = 0; i < decaySamples && startIdx + i < len; i++) {
      const env = Math.exp(-i / (decaySamples * 0.28))
      // Blend tiny glass resonance sine + soft water splash noise
      const tone = Math.sin((2 * Math.PI * pitch * i) / sr) * 0.35
      const splash = (Math.random() * 2 - 1) * 0.65
      const sample = (tone + splash) * env * amp
      left[startIdx + i] += sample * (1 - pan * 0.72)
      right[startIdx + i] += sample * (0.28 + pan * 0.72)
    }
  }

  crossfadeLoopEdges(left, 2048)
  crossfadeLoopEdges(right, 2048)
  return buf
}

function createFireCracklesBuffer(ctx: AudioContext, seconds = 10): AudioBuffer {
  const sr = ctx.sampleRate
  const len = sr * seconds
  const buf = ctx.createBuffer(2, len, sr)
  const left = buf.getChannelData(0)
  const right = buf.getChannelData(1)

  // Wood crackles & pops (~5.5 events/sec with varied intensity)
  const crackleCount = seconds * 6
  for (let c = 0; c < crackleCount; c++) {
    const startIdx = Math.floor(Math.random() * (len - 600))
    const pan = Math.random()
    const isBigPop = Math.random() > 0.76
    const amp = isBigPop ? 0.36 + Math.random() * 0.28 : 0.08 + Math.random() * 0.14
    const duration = Math.floor(sr * (isBigPop ? 0.0055 : 0.0025))

    for (let i = 0; i < duration && startIdx + i < len; i++) {
      const env = Math.exp(-i / (duration * 0.24))
      const burst = (Math.random() * 2 - 1) * env * amp
      left[startIdx + i] += burst * (1 - pan * 0.78)
      right[startIdx + i] += burst * (0.22 + pan * 0.78)
    }
  }

  crossfadeLoopEdges(left, 1024)
  crossfadeLoopEdges(right, 1024)
  return buf
}

class AmbientNoiseEngine {
  private ctx: AudioContext | null = null
  private pinkBuf: AudioBuffer | null = null
  private whiteBuf: AudioBuffer | null = null
  private dropsBuf: AudioBuffer | null = null
  private cracklesBuf: AudioBuffer | null = null

  private activeScene: ActiveScene | null = null
  private currentVolume = 0.55

  private ensureContext(): AudioContext | null {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        this.ctx = new AudioCtx()
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume()
      }
      return this.ctx
    } catch {
      return null
    }
  }

  private getPink(ctx: AudioContext): AudioBuffer {
    if (!this.pinkBuf) this.pinkBuf = createPinkNoiseBuffer(ctx, 10)
    return this.pinkBuf
  }

  private getWhite(ctx: AudioContext): AudioBuffer {
    if (!this.whiteBuf) this.whiteBuf = createBalancedWhiteBuffer(ctx, 8)
    return this.whiteBuf
  }

  private getDrops(ctx: AudioContext): AudioBuffer {
    if (!this.dropsBuf) this.dropsBuf = createRaindropsBuffer(ctx, 12)
    return this.dropsBuf
  }

  private getCrackles(ctx: AudioContext): AudioBuffer {
    if (!this.cracklesBuf) this.cracklesBuf = createFireCracklesBuffer(ctx, 10)
    return this.cracklesBuf
  }

  /** Perceptual volume curve (0.05..1 -> smooth audible gain) */
  private computeMasterGain(volume: number): number {
    const clamped = Math.max(0.02, Math.min(1, volume))
    return Math.pow(clamped, 1.4) * 0.62
  }

  play(soundId: AmbientSoundId, volume = this.currentVolume): void {
    this.currentVolume = volume
    const ctx = this.ensureContext()
    if (!ctx) return

    if (this.activeScene && this.activeScene.id === soundId) {
      this.setVolume(volume)
      return
    }

    // Fade out existing scene cleanly before starting new one
    if (this.activeScene) {
      this.fadeOutAndDispose(this.activeScene, 0.25)
      this.activeScene = null
    }

    const masterGain = ctx.createGain()
    const targetGain = this.computeMasterGain(volume)
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime)
    masterGain.gain.exponentialRampToValueAtTime(targetGain, ctx.currentTime + 0.65)
    masterGain.connect(ctx.destination)

    const stopables: Array<{ stop: () => void }> = []
    const nodes: AudioNode[] = [masterGain]

    const addLoopSource = (buf: AudioBuffer): AudioBufferSourceNode => {
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.loop = true
      src.start(0, Math.random() * Math.max(0.1, buf.duration - 1))
      stopables.push(src)
      nodes.push(src)
      return src
    }

    const addLfo = (freqHz: number, depth: number, targetParam: AudioParam): void => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freqHz
      gain.gain.value = depth
      osc.connect(gain)
      gain.connect(targetParam)
      osc.start()
      stopables.push(osc)
      nodes.push(osc, gain)
    }

    if (soundId === 'window-rain') {
      // Layer 1: Muffled steady outdoor rain wash behind window glass
      const rainWash = addLoopSource(this.getPink(ctx))
      const hp = ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 110
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 1280
      lp.Q.value = 0.65
      const washGain = ctx.createGain()
      washGain.gain.value = 0.82
      rainWash.connect(hp)
      hp.connect(lp)
      lp.connect(washGain)
      washGain.connect(masterGain)
      nodes.push(hp, lp, washGain)

      // Gentle wind gusts pushing rain against window
      addLfo(0.075, 280, lp.frequency)
      addLfo(0.06, 0.12, washGain.gain)

      // Layer 2: Soft scattered raindrops tapping glass pane
      const drops = addLoopSource(this.getDrops(ctx))
      const dropBp = ctx.createBiquadFilter()
      dropBp.type = 'bandpass'
      dropBp.frequency.value = 2150
      dropBp.Q.value = 0.65
      const dropGain = ctx.createGain()
      dropGain.gain.value = 0.34
      drops.connect(dropBp)
      dropBp.connect(dropGain)
      dropGain.connect(masterGain)
      nodes.push(dropBp, dropGain)

      // Layer 3: Warm indoor room resonance undertone
      const hum = addLoopSource(this.getPink(ctx))
      const humLp = ctx.createBiquadFilter()
      humLp.type = 'lowpass'
      humLp.frequency.value = 210
      const humGain = ctx.createGain()
      humGain.gain.value = 0.42
      hum.connect(humLp)
      humLp.connect(humGain)
      humGain.connect(masterGain)
      nodes.push(humLp, humGain)
    } else if (soundId === 'white-noise') {
      // Smooth studio-balanced white noise (pleasant for hours without harshness)
      const src = addLoopSource(this.getWhite(ctx))
      const hp = ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 130
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 5200
      lp.Q.value = 0.5
      const shelf = ctx.createBiquadFilter()
      shelf.type = 'highshelf'
      shelf.frequency.value = 2600
      shelf.gain.value = -4.5
      const gain = ctx.createGain()
      gain.gain.value = 0.72

      src.connect(hp)
      hp.connect(lp)
      lp.connect(shelf)
      shelf.connect(gain)
      gain.connect(masterGain)
      nodes.push(hp, lp, shelf, gain)
    } else if (soundId === 'ocean-waves') {
      // Rolling ocean surf with wave crest filter sweep + slow tide swell
      const surf = addLoopSource(this.getPink(ctx))
      const hp = ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 65
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 820
      lp.Q.value = 0.85
      const surfGain = ctx.createGain()
      surfGain.gain.value = 0.78

      surf.connect(hp)
      hp.connect(lp)
      lp.connect(surfGain)
      surfGain.connect(masterGain)
      nodes.push(hp, lp, surfGain)

      // ~10.5s ocean wave roll (both brightness & loudness swell together)
      addLfo(0.095, 580, lp.frequency)
      addLfo(0.095, 0.34, surfGain.gain)
      // Slower secondary tide modulation
      addLfo(0.038, 0.14, surfGain.gain)

      // Soft constant distant shoreline foam
      const distant = addLoopSource(this.getPink(ctx))
      const distLp = ctx.createBiquadFilter()
      distLp.type = 'lowpass'
      distLp.frequency.value = 340
      const distGain = ctx.createGain()
      distGain.gain.value = 0.28
      distant.connect(distLp)
      distLp.connect(distGain)
      distGain.connect(masterGain)
      nodes.push(distLp, distGain)
    } else if (soundId === 'forest-wind') {
      // Main soft wind rolling through pine forest
      const wind = addLoopSource(this.getPink(ctx))
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = 540
      bp.Q.value = 1.15
      const windGain = ctx.createGain()
      windGain.gain.value = 0.92
      wind.connect(bp)
      bp.connect(windGain)
      windGain.connect(masterGain)
      nodes.push(bp, windGain)

      addLfo(0.068, 240, bp.frequency)
      addLfo(0.082, 0.32, windGain.gain)

      // Airy leaf rustle shimmer
      const leaves = addLoopSource(this.getWhite(ctx))
      const leafBp = ctx.createBiquadFilter()
      leafBp.type = 'bandpass'
      leafBp.frequency.value = 2350
      leafBp.Q.value = 1.3
      const leafGain = ctx.createGain()
      leafGain.gain.value = 0.18
      leaves.connect(leafBp)
      leafBp.connect(leafGain)
      leafGain.connect(masterGain)
      nodes.push(leafBp, leafGain)

      addLfo(0.11, 0.11, leafGain.gain)
    } else if (soundId === 'fireplace') {
      // Layer 1: Warm low hearth roar
      const roar = addLoopSource(this.getPink(ctx))
      const hp = ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.value = 48
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = 250
      lp.Q.value = 0.8
      const roarGain = ctx.createGain()
      roarGain.gain.value = 1.05
      roar.connect(hp)
      hp.connect(lp)
      lp.connect(roarGain)
      roarGain.connect(masterGain)
      nodes.push(hp, lp, roarGain)

      // Organic flame flicker
      addLfo(0.32, 0.14, roarGain.gain)
      addLfo(0.14, 55, lp.frequency)

      // Layer 2: Woody crackles & ember pops
      const crackles = addLoopSource(this.getCrackles(ctx))
      const crackHp = ctx.createBiquadFilter()
      crackHp.type = 'highpass'
      crackHp.frequency.value = 1200
      const crackLp = ctx.createBiquadFilter()
      crackLp.type = 'lowpass'
      crackLp.frequency.value = 4800
      const crackGain = ctx.createGain()
      crackGain.gain.value = 0.45
      crackles.connect(crackHp)
      crackHp.connect(crackLp)
      crackLp.connect(crackGain)
      crackGain.connect(masterGain)
      nodes.push(crackHp, crackLp, crackGain)
    }

    this.activeScene = {
      id: soundId,
      masterGain,
      stopables,
      nodes
    }
  }

  setVolume(volume: number): void {
    this.currentVolume = volume
    if (!this.ctx || !this.activeScene) return
    const target = this.computeMasterGain(volume)
    this.activeScene.masterGain.gain.cancelScheduledValues(this.ctx.currentTime)
    this.activeScene.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08)
  }

  stop(): void {
    if (!this.activeScene) return
    this.fadeOutAndDispose(this.activeScene, 0.4)
    this.activeScene = null
  }

  private fadeOutAndDispose(scene: ActiveScene, fadeSec: number): void {
    const ctx = this.ctx
    if (ctx) {
      try {
        const g = scene.masterGain.gain
        g.cancelScheduledValues(ctx.currentTime)
        g.setValueAtTime(Math.max(0.0002, g.value), ctx.currentTime)
        g.exponentialRampToValueAtTime(0.0001, ctx.currentTime + fadeSec)
      } catch {
        // ignore
      }
    }
    setTimeout(() => {
      for (const s of scene.stopables) {
        try {
          s.stop()
        } catch {
          // ignore
        }
      }
      for (const n of scene.nodes) {
        try {
          n.disconnect()
        } catch {
          // ignore
        }
      }
    }, Math.round(fadeSec * 1000) + 60)
  }
}

export const ambientNoise = new AmbientNoiseEngine()
