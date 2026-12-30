import { describe, expect, it, vi } from 'vitest'
import { createInstallController, detectInstallPlatform, type EarlyInstall } from './install'

function fakeWindow(opts: { standalone?: boolean; iosStandalone?: boolean; early?: EarlyInstall } = {}) {
  const events = new EventTarget()
  const mediaEvents = new EventTarget()
  const media = {
    matches: !!opts.standalone,
    addEventListener: mediaEvents.addEventListener.bind(mediaEvents),
  }
  const win = Object.assign(events, {
    matchMedia: (query: string) => {
      expect(query).toBe('(display-mode: standalone)')
      return media
    },
    navigator: { standalone: opts.iosStandalone },
    __ldrEarlyInstall: opts.early,
  })
  return {
    win: win as unknown as Window,
    setStandalone(value: boolean) {
      media.matches = value
      mediaEvents.dispatchEvent(new Event('change'))
    },
  }
}

function promptEvent(outcome: 'accepted' | 'dismissed' = 'accepted', fail = false) {
  const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(() => (fail ? Promise.reject(new Error('unavailable')) : Promise.resolve())),
    userChoice: Promise.resolve({ outcome }),
  })
  return event
}

describe('install prompt', () => {
  it('captures and prevents the browser prompt before any subscriber, then installs once', async () => {
    const { win } = fakeWindow()
    const c = createInstallController(win)
    const event = promptEvent('accepted')
    win.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(c.getSnapshot()).toEqual({ hidden: false, canPrompt: true, prompting: false })

    const result = c.install()
    expect(event.prompt).toHaveBeenCalledTimes(1)
    await expect(c.install()).resolves.toBe('busy')
    await expect(result).resolves.toBe('accepted')
    expect(c.getSnapshot()).toEqual({ hidden: true, canPrompt: false, prompting: false })
    await expect(c.install()).resolves.toBe('installed')
    expect(event.prompt).toHaveBeenCalledTimes(1)
  })

  it('does not reuse a dismissed prompt and waits for a new offer', async () => {
    const { win } = fakeWindow()
    const c = createInstallController(win)
    const first = promptEvent('dismissed')
    win.dispatchEvent(first)
    await expect(c.install()).resolves.toBe('dismissed')
    expect(c.getSnapshot()).toEqual({ hidden: false, canPrompt: false, prompting: false })
    await expect(c.install()).resolves.toBe('manual')
    expect(first.prompt).toHaveBeenCalledTimes(1)

    const second = promptEvent('accepted')
    win.dispatchEvent(second)
    await expect(c.install()).resolves.toBe('accepted')
    expect(second.prompt).toHaveBeenCalledTimes(1)
  })

  it('takes over a prompt captured before the app bundle loaded', async () => {
    const event = promptEvent('accepted')
    const stop = vi.fn()
    const { win } = fakeWindow({ early: { prompt: event, installed: false, stop } })
    const c = createInstallController(win)
    expect(stop).toHaveBeenCalledOnce()
    expect(c.getSnapshot().canPrompt).toBe(true)
    await expect(c.install()).resolves.toBe('accepted')
  })

  it('offers manual steps when no prompt is available or prompting fails', async () => {
    const { win } = fakeWindow()
    const c = createInstallController(win)
    await expect(c.install()).resolves.toBe('manual')
    const event = promptEvent('accepted', true)
    win.dispatchEvent(event)
    await expect(c.install()).resolves.toBe('manual')
    expect(c.getSnapshot().canPrompt).toBe(false)
    await expect(c.install()).resolves.toBe('manual')
    expect(event.prompt).toHaveBeenCalledTimes(1)
  })

  it('hides after appinstalled and notifies subscribers', async () => {
    const { win } = fakeWindow()
    const c = createInstallController(win)
    const listener = vi.fn()
    const unsubscribe = c.subscribe(listener)
    const event = promptEvent()
    win.dispatchEvent(event)
    win.dispatchEvent(new Event('appinstalled'))
    expect(c.getSnapshot().hidden).toBe(true)
    expect(listener).toHaveBeenCalledTimes(2)
    await expect(c.install()).resolves.toBe('installed')
    expect(event.prompt).not.toHaveBeenCalled()
    unsubscribe()
    win.dispatchEvent(promptEvent())
    expect(c.getSnapshot().hidden).toBe(false)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it.each([{ standalone: true }, { iosStandalone: true }])('hides when already running installed: %o', async (opts) => {
    const { win } = fakeWindow(opts)
    const c = createInstallController(win)
    expect(c.getSnapshot().hidden).toBe(true)
    win.dispatchEvent(promptEvent())
    expect(c.getSnapshot()).toEqual({ hidden: true, canPrompt: false, prompting: false })
    await expect(c.install()).resolves.toBe('installed')
  })

  it('follows changes into and out of standalone display mode', () => {
    const { win, setStandalone } = fakeWindow()
    const c = createInstallController(win)
    setStandalone(true)
    expect(c.getSnapshot().hidden).toBe(true)
    setStandalone(false)
    expect(c.getSnapshot().hidden).toBe(false)
  })

  it('detects Android, iPhone and iPadOS', () => {
    expect(detectInstallPlatform('Mozilla/5.0 (Linux; Android 15; Pixel 9)')).toBe('android')
    expect(detectInstallPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('ios')
    expect(detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15)', 5)).toBe('ios')
    expect(detectInstallPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('other')
  })
})
