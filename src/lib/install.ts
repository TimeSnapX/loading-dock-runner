interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' } | void> | void
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export interface InstallState {
  hidden: boolean
  canPrompt: boolean
  prompting: boolean
}

export type InstallResult = 'accepted' | 'dismissed' | 'installed' | 'manual' | 'busy'

export interface EarlyInstall {
  prompt: Event | null
  installed: boolean
  stop: () => void
}

declare global {
  interface Window {
    __ldrEarlyInstall?: EarlyInstall
  }
}

export function createInstallController(win: Window) {
  const media = typeof win.matchMedia === 'function' ? win.matchMedia('(display-mode: standalone)') : null
  const listeners = new Set<() => void>()
  const early = win.__ldrEarlyInstall
  let deferred = (early?.prompt as BeforeInstallPromptEvent | null | undefined) ?? null
  let installed = early?.installed ?? false
  let prompting = false
  early?.stop()

  const standalone = () =>
    !!media?.matches || (win.navigator as Navigator & { standalone?: boolean }).standalone === true

  const compute = (): InstallState => ({
    hidden: installed || standalone(),
    canPrompt: deferred !== null,
    prompting,
  })
  let state = compute()

  function update() {
    const next = compute()
    if (next.hidden === state.hidden && next.canPrompt === state.canPrompt && next.prompting === state.prompting) return
    state = next
    listeners.forEach((l) => l())
  }

  win.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    // A new offer from the browser means the app can be installed again (e.g. after uninstalling).
    installed = false
    deferred = standalone() ? null : (event as BeforeInstallPromptEvent)
    update()
  })

  win.addEventListener('appinstalled', () => {
    installed = true
    deferred = null
    update()
  })

  media?.addEventListener?.('change', update)
  win.addEventListener('pageshow', update)

  async function install(): Promise<InstallResult> {
    if (installed || standalone()) return 'installed'
    if (prompting) return 'busy'
    const event = deferred
    if (!event) return 'manual'

    // Each browser event can be used only once. Call prompt() before awaiting so it
    // still runs inside the user's tap.
    deferred = null
    prompting = true
    update()
    try {
      const prompted = event.prompt()
      const [, choice] = await Promise.all([prompted, event.userChoice])
      if (installed || standalone()) return 'installed'
      if (choice.outcome === 'accepted') {
        installed = true
        deferred = null
        return 'accepted'
      }
      return 'dismissed'
    } catch {
      return installed || standalone() ? 'installed' : 'manual'
    } finally {
      prompting = false
      update()
    }
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    install,
  }
}

export type InstallPlatform = 'ios' | 'android' | 'other'

export function detectInstallPlatform(userAgent: string, maxTouchPoints = 0): InstallPlatform {
  if (/iPad|iPhone|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && maxTouchPoints > 1)) return 'ios'
  if (/Android/i.test(userAgent)) return 'android'
  return 'other'
}

export const installController = typeof window !== 'undefined' ? createInstallController(window) : null
