import { useEffect, useRef } from 'react'
import { useStore } from '../store/useStore.js'
import { sharingOn, publication } from '../lib/social.js'
import { publishSocial, unpublishSocial } from '../lib/social-api.js'

// Keeps what this profile shares with its friends current (lib/social.js). While sharing is on
// and the app is signed in, the card and recent events are published whenever they change — a
// finished workout, an edit, a sync from another device — and once on opening the app. Renders
// nothing. A failed publish is simply tried again at the next change: the card is derived, so
// there is nothing to lose.
const DEBOUNCE_MS = 1500

export default function SocialSync() {
  const S = useStore(s => s.S)
  const user = useStore(s => s.user)
  const sent = useRef(null)            // what the server last got from this tab: a body, 'off', or null
  const on = !!user && sharingOn(S)
  // The body as a string is the change detector: `weekEnd` and every count in it only move when
  // the history, the plan or the calendar week does.
  const body = on ? JSON.stringify(publication(S)) : null
  useEffect(() => {
    if (!user) { sent.current = null; return }
    if (!on) {
      // Switched off here (the setting, or the motivation features as a whole): take it down.
      // A tab that never published has nothing to take down and stays quiet.
      if (sent.current && sent.current !== 'off') { sent.current = 'off'; unpublishSocial().catch(() => { sent.current = null }) }
      return
    }
    if (sent.current === body) return
    const tm = setTimeout(() => {
      sent.current = body
      publishSocial(useStore.getState().S).catch(() => { sent.current = null })
    }, DEBOUNCE_MS)
    return () => clearTimeout(tm)
  }, [user, on, body])
  return null
}
