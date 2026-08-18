import {
  AUDIO_FADE_MS,
  BLACK_HOLD_MS,
  CRAWL_MS,
  CROSSFADE_MS,
  FLAG_CODEX_EXILUS,
  FLAG_PROLOGUE_PENDING,
  FLAG_PROLOGUE_SEEN,
  HINT_MS,
  LANDING_STORAGE_KEY,
  PRELUDE_SRC,
  PROLOGUE_PLATES,
  SKIP_FADE_MS,
  SKIP_HOLD_MS,
} from '../data/lore/prologue'
import { escapeHtml, navigate } from '../router'
import { getSessionAccount, updateCharacter } from '../storage/auth'
import type { Screen } from './screenUtils'

export class PrologueScreen implements Screen {
  private root: HTMLElement | null = null
  private audio: HTMLAudioElement | null = null
  private raf = 0
  private lastTs = 0
  private elapsed = 0
  private paused = false
  private rushing = false
  private exiting = false
  private playing = false
  private dead = false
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
          <p class="prologue-paused" hidden>Paused</p>
        </div>
        <div class="prologue-bar is-top"></div>
        <div class="prologue-bar is-bottom">
          <div class="prologue-crawl">
            ${PROLOGUE_PLATES.map(
              (plate) => `
                <section class="prologue-stanza">
                  <p class="prologue-roman">${escapeHtml(plate.roman)} · ${escapeHtml(plate.title)}</p>
                  <p class="prologue-body">${escapeHtml(plate.body)}</p>
                </section>
              `,
            ).join('')}
          </div>
        </div>
        <p class="prologue-hint is-gone">Space  pause &nbsp;·&nbsp; S  rush &nbsp;·&nbsp; Esc  skip</p>
        <p class="prologue-begin">Space to begin</p>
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
    this.root = null
  }

  private async tryStart(): Promise<void> {
    if (this.dead || this.playing) return
    try {
      await this.audio?.play()
      if (this.dead) return
      this.playing = true
    } catch {
      /* browsers may block autoplay; Space starts the crawl */
    }
  }

  private tick(now: number): void {
    if (this.dead) return
    const dt = Math.min(64, now - this.lastTs)
    this.lastTs = now

    if (this.playing && !this.paused && !this.exiting) {
      this.elapsed += dt * (this.rushing ? 3 : 1)
    }

    this.paint()

    if (this.playing && this.elapsed >= CRAWL_MS) {
      void this.finish(false)
      return
    }

    this.raf = requestAnimationFrame((ts) => this.tick(ts))
  }

  private paint(): void {
    const root = this.root
    if (!root) return

    const stills = root.querySelectorAll<HTMLImageElement>('.prologue-still')
    stills.forEach((img, index) => {
      img.style.opacity = String(this.stillOpacity(index))
    })

    const well = root.querySelector<HTMLElement>('.prologue-bar.is-bottom')
    const crawl = root.querySelector<HTMLElement>('.prologue-crawl')
    if (well && crawl) {
      const travel = crawl.scrollHeight + well.clientHeight
      const y = well.clientHeight - (this.elapsed / CRAWL_MS) * travel
      crawl.style.transform = `translateY(${y}px)`
    }

    const hint = root.querySelector('.prologue-hint')
    hint?.classList.toggle('is-gone', !this.playing || this.elapsed >= HINT_MS)
    this.setHidden('.prologue-paused', !(this.playing && this.paused && !this.exiting))
    this.setHidden('.prologue-begin', this.playing || this.exiting)

    if (this.audio && this.playing && !this.exiting) {
      this.audio.playbackRate = this.paused ? this.audio.playbackRate : this.rushing ? 3 : 1
      const fadeStart = CRAWL_MS - AUDIO_FADE_MS
      const fadeT = this.elapsed <= fadeStart ? 0 : Math.min(1, (this.elapsed - fadeStart) / AUDIO_FADE_MS)
      this.audio.volume = Math.max(0, 1 - fadeT)
      const want = this.elapsed / 1000
      if (!this.paused && !this.rushing && Math.abs(this.audio.currentTime - want) > 0.35) {
        try {
          this.audio.currentTime = Math.min(want, this.audio.duration || want)
        } catch {
          /* ignore seek until the wav is ready */
        }
      }
    }
  }

  private stillOpacity(index: number): number {
    const start = PROLOGUE_PLATES[index].startMs
    if (this.elapsed < start) return 0
    if (index === 0) return 1
    const t = Math.min(1, (this.elapsed - start) / CROSSFADE_MS)
    return t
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
    if (!this.audio) return
    if (this.paused) this.audio.pause()
    else void this.audio.play().catch(() => undefined)
  }

  private async finish(skipped: boolean): Promise<void> {
    if (this.exiting || this.dead) return
    this.exiting = true
    this.rushing = false

    const fade = skipped ? SKIP_FADE_MS : 280
    const hold = skipped ? SKIP_HOLD_MS : BLACK_HOLD_MS
    this.root?.querySelector('.prologue-black')?.classList.add('is-on')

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
