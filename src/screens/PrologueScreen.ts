import {
  AUDIO_FADE_MS,
  AUDIO_FADE_IN_DELAY_MS,
  AUDIO_FADE_IN_MS,
  AUDIO_FADE_OUT_DELAY_MS,
  CLOSE_OUT_MS,
  CROSSFADE_MS,
  EPILOGUE_LINE,
  FIGURE_FADE_MS,
  FIGURE_HOLD_MS,
  FIGURE_OPACITY,
  FLAG_CODEX_EXILUS,
  FLAG_PROLOGUE_PENDING,
  FLAG_PROLOGUE_SEEN,
  HINT_MS,
  LANDING_STORAGE_KEY,
  LINE_FADE_MS,
  LINE_HOLD_MS,
  POST_FADE_HOLD_MS,
  PRELUDE_SRC,
  PROLOGUE_FX,
  PROLOGUE_PLATES,
  PROLOGUE_SFX,
  SCROLL_PX_PER_SEC,
  SKIP_FADE_MS,
  SKIP_HOLD_MS,
  type PrologueFxId,
} from '../data/lore/prologue'
import { escapeHtml, navigate } from '../router'
import { getSessionAccount, updateCharacter } from '../storage/auth'
import type { Screen } from './screenUtils'

type Phase = 'fade-in' | 'hold' | 'scroll' | 'fade-black' | 'line' | 'figure' | 'out'

export class PrologueScreen implements Screen {
  private root: HTMLElement | null = null
  private audio: HTMLAudioElement | null = null
  private raf = 0
  private lastTs = 0
  private elapsed = 0
  private phaseT = 0
  private plate = 0
  private phase: Phase = 'fade-in'
  private scrollY = 0
  private paused = false
  private rushing = false
  private exiting = false
  private playing = false
  private dead = false
  private musicOutElapsed = 0
  private readonly fxArmedAt = new Map<PrologueFxId, number>()
  private readonly fxUntil = new Map<PrologueFxId, number>()
  private readonly fxDone = new Set<PrologueFxId>()
  private readonly sfx = new Map<PrologueFxId, HTMLAudioElement>()
  private readonly onKeyDown = (event: KeyboardEvent) => this.handleKeyDown(event)
  private readonly onKeyUp = (event: KeyboardEvent) => this.handleKeyUp(event)

  mount(container: HTMLElement): void {
    const account = getSessionAccount()
    if (!account?.character) {
      navigate('login')
      return
    }

    container.innerHTML = `
      <div class="prologue" role="dialog" aria-label="Prologue">
        <div class="prologue-stage">
          ${PROLOGUE_PLATES.map(
            (plate) =>
              `<img class="prologue-still" data-plate="${plate.id}" src="${plate.src}" alt="" draggable="false" />`,
          ).join('')}
          <div class="prologue-fx-rip" aria-hidden="true">
            <img class="prologue-fx-rip-half is-left" alt="" draggable="false" />
            <img class="prologue-fx-rip-half is-right" alt="" draggable="false" />
          </div>
          <div class="prologue-fx-flames" aria-hidden="true">${flameBits()}</div>
          <p class="prologue-paused" hidden>Paused</p>
        </div>
        <div class="prologue-bar is-top"></div>
        <div class="prologue-bar is-bottom">
          <div class="prologue-crawl">
            ${PROLOGUE_PLATES.map(
              (plate, index) => `
                <section class="prologue-stanza" data-stanza="${index}">
                  ${plate.paragraphs.map((para) => `<p class="prologue-body">${decorateCrawl(para)}</p>`).join('')}
                </section>
              `,
            ).join('')}
          </div>
        </div>
        <div class="prologue-close">
          <p class="prologue-epilogue">${escapeHtml(EPILOGUE_LINE)}</p>
          <img class="prologue-figure" src="/prologue/hooded.svg" alt="" draggable="false" />
        </div>
        <p class="prologue-hint is-gone">Space  pause &nbsp;·&nbsp; S  rush &nbsp;·&nbsp; Esc  skip</p>
        <p class="prologue-begin">Space to begin</p>
        <div class="prologue-fx-screen" aria-hidden="true">
          <div class="prologue-fx-burst"></div>
          <div class="prologue-fx-blink"></div>
          ${glitchBands()}
        </div>
        <div class="prologue-black"></div>
      </div>
    `

    this.root = container.querySelector('.prologue')
    this.audio = new Audio(PRELUDE_SRC)
    this.audio.preload = 'auto'
    this.audio.loop = false
    const pitched = this.audio as HTMLAudioElement & { preservesPitch?: boolean }
    pitched.preservesPitch = true

    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)

    this.lastTs = performance.now()
    this.raf = requestAnimationFrame((ts) => this.tick(ts))
    this.loadSfx()
    void this.tryStart()
  }

  unmount(): void {
    this.dead = true
    cancelAnimationFrame(this.raf)
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    if (this.audio) {
      this.audio.pause()
      this.audio.src = ''
      this.audio = null
    }
    this.stopSfx(true)
    this.root = null
  }

  private async tryStart(): Promise<void> {
    if (this.dead || this.playing) return
    try {
      await this.audio?.play()
      if (this.dead || !this.audio) return
      this.audio.pause()
      this.audio.currentTime = 0
      this.audio.volume = 0
      this.playing = true
      await this.unlockSfx()
    } catch {
      /* browsers may block autoplay; Space starts the crawl */
    }
  }

  private tick(now: number): void {
    if (this.dead) return
    const dt = Math.min(64, now - this.lastTs)
    this.lastTs = now
    const rate = this.rushing ? 3 : 1

    if (this.playing && !this.paused && !this.exiting) {
      this.elapsed += dt * rate
      this.advance(dt * rate)
      if (this.phase === 'fade-black' || this.phase === 'line' || this.phase === 'figure' || this.phase === 'out') {
        this.musicOutElapsed += dt * rate
      }
    }

    this.paint()
    this.raf = requestAnimationFrame((ts) => this.tick(ts))
  }

  private advance(dt: number): void {
    this.phaseT += dt

    if (this.phase === 'fade-in') {
      if (this.phaseT >= CROSSFADE_MS) this.setPhase('hold')
      return
    }

    if (this.phase === 'hold') {
      if (this.phaseT >= POST_FADE_HOLD_MS) {
        this.scrollY = this.wellHeight()
        this.setPhase('scroll')
      }
      return
    }

    if (this.phase === 'scroll') {
      const stanza = this.stanzaEl(this.plate)
      const height = stanza?.scrollHeight ?? 0
      this.scrollY -= (SCROLL_PX_PER_SEC / 1000) * dt
      if (this.scrollY + height <= 0) {
        if (this.plate + 1 < PROLOGUE_PLATES.length) {
          this.plate += 1
          this.setPhase('fade-in')
        } else {
          this.setPhase('fade-black')
        }
      }
      return
    }

    if (this.phase === 'fade-black' && this.phaseT >= CROSSFADE_MS) {
      this.setPhase('line')
      return
    }

    if (this.phase === 'line' && this.phaseT >= LINE_FADE_MS + LINE_HOLD_MS) {
      this.setPhase('figure')
      return
    }

    if (this.phase === 'figure' && this.phaseT >= FIGURE_FADE_MS + FIGURE_HOLD_MS) {
      this.setPhase('out')
      return
    }

    if (this.phase === 'out' && this.phaseT >= CLOSE_OUT_MS) {
      void this.finish(false)
    }
  }

  private setPhase(phase: Phase): void {
    this.phase = phase
    this.phaseT = 0
    if (phase === 'scroll') this.scrollY = this.wellHeight()
  }

  private paint(): void {
    const root = this.root
    if (!root) return

    const fade = Math.min(1, this.phaseT / CROSSFADE_MS)
    const stills = root.querySelectorAll<HTMLImageElement>('.prologue-still')
    stills.forEach((img, index) => {
      img.style.opacity = String(this.stillOpacity(index, fade))
    })

    const well = this.wellHeight()
    PROLOGUE_PLATES.forEach((_, index) => {
      const stanza = this.stanzaEl(index)
      if (!stanza) return
      const active = this.phase === 'scroll' && index === this.plate
      stanza.style.opacity = active ? '1' : '0'
      stanza.style.transform = `translateY(${active ? this.scrollY : well}px)`
    })

    const lineT =
      this.phase === 'line'
        ? Math.min(1, this.phaseT / LINE_FADE_MS)
        : this.phase === 'figure'
          ? 1
          : this.phase === 'out'
            ? 1 - Math.min(1, this.phaseT / CLOSE_OUT_MS)
            : 0
    const figureT =
      this.phase === 'figure'
        ? Math.min(1, this.phaseT / FIGURE_FADE_MS)
        : this.phase === 'out'
          ? 1 - Math.min(1, this.phaseT / CLOSE_OUT_MS)
          : 0

    const epilogue = root.querySelector<HTMLElement>('.prologue-epilogue')
    const figure = root.querySelector<HTMLElement>('.prologue-figure')
    if (epilogue) epilogue.style.opacity = String(lineT)
    if (figure) figure.style.opacity = String(figureT * FIGURE_OPACITY)

    const crawling = this.phase === 'fade-in' || this.phase === 'hold' || this.phase === 'scroll'
    const hint = root.querySelector('.prologue-hint')
    hint?.classList.toggle('is-gone', !this.playing || this.elapsed >= HINT_MS || !crawling)
    this.setHidden('.prologue-paused', !(this.playing && this.paused && !this.exiting))
    this.setHidden('.prologue-begin', this.playing || this.exiting)

    this.paintAudio()
    this.paintFx()
  }

  private stillOpacity(index: number, fade: number): number {
    if (this.phase === 'fade-in') {
      if (index === this.plate) return fade
      if (index === this.plate - 1) return 1 - fade
      return 0
    }
    if (this.phase === 'hold' || this.phase === 'scroll') {
      return index === this.plate ? 1 : 0
    }
    if (this.phase === 'fade-black') {
      return index === this.plate ? 1 - fade : 0
    }
    return 0
  }

  private paintFx(): void {
    const root = this.root
    if (!root) return
    const well = root.querySelector<HTMLElement>('.prologue-bar.is-bottom')
    if (!well) return

    for (const fx of PROLOGUE_FX) {
      const until = this.fxUntil.get(fx.id)
      if (until !== undefined && this.elapsed >= until) {
        this.fxUntil.delete(fx.id)
        root.classList.remove(`is-fx-${fx.id}`)
      }
      if (fx.id === 'flames' && this.fxUntil.has('flames')) {
        const spec = PROLOGUE_FX.find((row) => row.id === 'flames')
        const until = this.fxUntil.get('flames') ?? 0
        const start = until - (spec?.durationMs ?? 1)
        const spread = Math.min(1, Math.max(0, (this.elapsed - start) / (spec?.durationMs ?? 1)))
        root.style.setProperty('--fire-spread', spread.toFixed(3))
      }
      if (fx.id === 'glitch' && this.fxUntil.has('glitch') && Math.random() < 0.4) {
        this.scatterGlitch()
      }
      if (this.fxDone.has(fx.id) || this.phase !== 'scroll') continue

      const span = root.querySelector<HTMLElement>(`[data-fx="${fx.id}"]`)
      if (span && overlaps(span, well) && !this.fxArmedAt.has(fx.id)) {
        this.fxArmedAt.set(fx.id, this.elapsed)
      }
      const armed = this.fxArmedAt.get(fx.id)
      if (armed === undefined || this.elapsed - armed < fx.delayMs) continue

      this.fireFx(fx.id, fx.durationMs)
    }
  }

  private fireFx(id: PrologueFxId, durationMs: number): void {
    const root = this.root
    if (!root) return
    this.fxDone.add(id)
    this.fxUntil.set(id, this.elapsed + durationMs)
    root.classList.add(`is-fx-${id}`)

    if (id === 'glitch') this.scatterGlitch()
    this.playSfx(id)
    if (id === 'rip') {
      const src = PROLOGUE_PLATES[this.plate]?.src ?? ''
      root.querySelectorAll<HTMLImageElement>('.prologue-fx-rip-half').forEach((img) => {
        img.src = src
      })
    }
  }

  private scatterGlitch(): void {
    this.root?.querySelectorAll<HTMLElement>('.prologue-fx-band').forEach((band) => {
      band.style.top = `${Math.floor(Math.random() * 92)}%`
      band.style.height = `${4 + Math.floor(Math.random() * 18)}px`
      band.style.transform = `translateX(${(Math.random() * 2 - 1) * 28}px)`
    })
  }

  private loadSfx(): void {
    for (const id of Object.keys(PROLOGUE_SFX) as PrologueFxId[]) {
      const clip = new Audio(PROLOGUE_SFX[id])
      clip.preload = 'auto'
      clip.volume = 0.85
      this.sfx.set(id, clip)
    }
  }

  private async unlockSfx(): Promise<void> {
    for (const clip of this.sfx.values()) {
      const volume = clip.volume
      clip.volume = 0
      try {
        await clip.play()
        clip.pause()
        clip.currentTime = 0
      } catch {
        /* wait for a later gesture */
      }
      clip.volume = volume
    }
  }

  private playSfx(id: PrologueFxId): void {
    const clip = this.sfx.get(id)
    if (!clip || this.paused) return
    clip.currentTime = 0
    clip.playbackRate = 1
    void clip.play().catch(() => undefined)
  }

  private pauseSfx(): void {
    this.sfx.forEach((clip) => {
      if (!clip.paused) clip.pause()
    })
  }

  private resumeSfx(): void {
    this.sfx.forEach((clip) => {
      if (clip.currentTime > 0 && clip.currentTime < (clip.duration || Infinity) && clip.paused) {
        void clip.play().catch(() => undefined)
      }
    })
  }

  private stopSfx(clear: boolean): void {
    this.sfx.forEach((clip) => {
      clip.pause()
      clip.currentTime = 0
      if (clear) clip.src = ''
    })
    if (clear) this.sfx.clear()
  }

  private paintAudio(): void {
    if (!this.audio || !this.playing || this.exiting) return
    this.audio.playbackRate = this.paused ? this.audio.playbackRate : this.rushing ? 3 : 1

    if (this.elapsed < AUDIO_FADE_IN_DELAY_MS) {
      this.audio.volume = 0
      if (!this.audio.paused) this.audio.pause()
      return
    }

    if (this.audio.paused && !this.paused) {
      this.audio.volume = 0
      void this.audio.play().catch(() => undefined)
    }

    let volume = 1
    if (this.elapsed < AUDIO_FADE_IN_DELAY_MS + AUDIO_FADE_IN_MS) {
      volume = (this.elapsed - AUDIO_FADE_IN_DELAY_MS) / AUDIO_FADE_IN_MS
    }

    if (this.musicOutElapsed > AUDIO_FADE_OUT_DELAY_MS) {
      volume *= 1 - Math.min(1, (this.musicOutElapsed - AUDIO_FADE_OUT_DELAY_MS) / AUDIO_FADE_MS)
    }

    this.audio.volume = Math.max(0, Math.min(1, volume))
  }

  private wellHeight(): number {
    return this.root?.querySelector<HTMLElement>('.prologue-bar.is-bottom')?.clientHeight ?? 0
  }

  private stanzaEl(index: number): HTMLElement | null {
    return this.root?.querySelector(`[data-stanza="${index}"]`) ?? null
  }

  private handleKeyDown(event: KeyboardEvent): void {
    if (event.repeat) {
      if (event.code === 'KeyS' || event.code === 'ArrowDown') event.preventDefault()
      return
    }

    if (event.code === 'Space') {
      event.preventDefault()
      if (!this.playing) {
        void this.tryStart()
        return
      }
      this.togglePause()
      return
    }

    if (event.code === 'KeyS' || event.code === 'ArrowDown') {
      event.preventDefault()
      if (!this.playing || this.exiting) return
      this.rushing = true
      if (this.audio && !this.paused) this.audio.playbackRate = 3
      return
    }

    if (event.code === 'Escape') {
      event.preventDefault()
      void this.finish(true)
    }
  }

  private handleKeyUp(event: KeyboardEvent): void {
    if (event.code === 'KeyS' || event.code === 'ArrowDown') {
      this.rushing = false
      if (this.audio && this.playing && !this.paused && !this.exiting) {
        this.audio.playbackRate = 1
      }
    }
  }

  private togglePause(): void {
    if (!this.playing || this.exiting) return
    this.paused = !this.paused
    if (this.paused) {
      this.audio?.pause()
      this.pauseSfx()
      return
    }
    if (this.audio && this.elapsed >= AUDIO_FADE_IN_DELAY_MS) {
      void this.audio.play().catch(() => undefined)
    }
    this.resumeSfx()
  }

  private async finish(skipped: boolean): Promise<void> {
    if (this.exiting || this.dead) return
    this.exiting = true
    this.rushing = false
    this.stopSfx(false)
    this.root?.querySelector('.prologue-black')?.classList.add('is-on')

    const fade = skipped ? SKIP_FADE_MS : 280
    const hold = skipped ? SKIP_HOLD_MS : 400
    const startVol = this.audio?.volume ?? 0
    const t0 = performance.now()
    while (this.audio && !this.dead) {
      const t = Math.min(1, (performance.now() - t0) / fade)
      this.audio.volume = startVol * (1 - t)
      if (t >= 1) break
      await wait(32)
    }
    this.audio?.pause()
    await wait(hold)
    if (this.dead) return

    savePrologueFlags()
    sessionStorage.setItem(LANDING_STORAGE_KEY, '1')
    navigate('game')
  }

  private setHidden(selector: string, hidden: boolean): void {
    const el = this.root?.querySelector<HTMLElement>(selector)
    if (el) el.hidden = hidden
  }
}

function savePrologueFlags(): void {
  const account = getSessionAccount()
  if (!account?.character) return
  updateCharacter(account.id, {
    flags: {
      ...account.character.flags,
      [FLAG_PROLOGUE_PENDING]: false,
      [FLAG_PROLOGUE_SEEN]: true,
      [FLAG_CODEX_EXILUS]: true,
    },
  })
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function decorateCrawl(text: string): string {
  const hits = PROLOGUE_FX.map((fx) => ({ fx, index: text.indexOf(fx.phrase) }))
    .filter((hit) => hit.index >= 0)
    .sort((a, b) => a.index - b.index)
  if (!hits.length) return escapeHtml(text)

  let cursor = 0
  let html = ''
  for (const hit of hits) {
    if (hit.index < cursor) continue
    html += escapeHtml(text.slice(cursor, hit.index))
    html += `<span data-fx="${hit.fx.id}">${escapeHtml(hit.fx.phrase)}</span>`
    cursor = hit.index + hit.fx.phrase.length
  }
  return html + escapeHtml(text.slice(cursor))
}

function overlaps(span: HTMLElement, well: HTMLElement): boolean {
  const a = span.getBoundingClientRect()
  const b = well.getBoundingClientRect()
  return a.bottom > b.top + 4 && a.top < b.bottom - 4 && a.width > 0 && a.height > 0
}

function glitchBands(): string {
  return Array.from({ length: 10 }, (_, i) => `<div class="prologue-fx-band is-${i % 3}"></div>`).join('')
}

function flameBits(): string {
  return Array.from({ length: 40 }, (_, i) => {
    const left = 2 + ((i * 13) % 96)
    const delay = (i * 180) % 7000
    const tall = 16 + (i % 7) * 8
    const rise = 2.2 + (i % 5) * 0.35
    return `<span class="prologue-fx-flame" style="left:${left}%;animation-delay:${delay}ms;animation-duration:${rise}s;height:${tall}px"></span>`
  }).join('')
}
