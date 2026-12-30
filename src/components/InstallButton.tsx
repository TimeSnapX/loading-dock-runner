import { useCallback, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { detectInstallPlatform, installController } from '../lib/install'
import { Sheet } from './Sheet'

const unavailable = { hidden: true, canPrompt: false, prompting: false }
const noopSubscribe = () => () => {}
const getUnavailable = () => unavailable

export function InstallButton() {
  const state = useSyncExternalStore(
    installController?.subscribe ?? noopSubscribe,
    installController?.getSnapshot ?? getUnavailable,
  )
  const [showHelp, setShowHelp] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)

  const closeHelp = useCallback(() => {
    setShowHelp(false)
    buttonRef.current?.focus()
  }, [])

  if (state.hidden || !installController) return null

  const platform = detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints)

  async function onClick() {
    const result = await installController!.install()
    if (result === 'manual') setShowHelp(true)
  }

  const android = (
    <section>
      <h3>Android or Chrome</h3>
      <ol>
        <li>Open this page in Chrome.</li>
        <li>Tap the <b>⋮</b> menu at the top right.</li>
        <li>Tap <b>Add to Home screen</b>, then <b>Install</b>.</li>
      </ol>
    </section>
  )
  const ios = (
    <section>
      <h3>iPhone or iPad</h3>
      <ol>
        <li>Open this page in Safari.</li>
        <li>Tap <b>Share</b>.</li>
        <li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
      </ol>
    </section>
  )

  return (
    <div className="install-app">
      <button
        ref={buttonRef}
        type="button"
        className="btn install-app__button"
        onClick={() => void onClick()}
        disabled={state.prompting}
        data-testid="install-app"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3v12m-4-4 4 4 4-4" />
          <path d="M5 16v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" />
        </svg>
        Install app
      </button>
      {showHelp &&
        createPortal(
          <Sheet title="Install Loading Dock Runner" onClose={closeHelp} labelId="install-sheet-title">
            <div className="install-app__help">
              {platform === 'ios' ? ios : android}
              {platform === 'other' && ios}
              <p>If you opened this link inside another app, open it in your browser first.</p>
              <button type="button" className="btn btn--primary" onClick={closeHelp}>
                Got it
              </button>
            </div>
          </Sheet>,
          document.body,
        )}
    </div>
  )
}
