'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'

// Keeps the phone screen lit while the app is on screen (Screen Wake Lock API). The choice is saved on this device.
const KEY = 'wdp_keep_awake'
const CHANGED = 'wdp-keep-awake'

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange)
  return () => window.removeEventListener(CHANGED, onChange)
}
const never = () => () => {}

function saved() {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

export function useKeepAwake() {
  const on = useSyncExternalStore(subscribe, saved, () => false)
  const supported = useSyncExternalStore(never, () => 'wakeLock' in navigator, () => true)
  const [refused, setRefused] = useState(false)

  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let asking = false
    let stopped = false

    const hold = async () => {
      if (stopped || asking || document.visibilityState !== 'visible' || (lock && !lock.released)) return
      asking = true
      try {
        const next = await navigator.wakeLock.request('screen')
        if (stopped) { await next.release(); return }
        lock = next
        setRefused(false)
      } catch {
        if (!stopped) setRefused(true)
      } finally {
        asking = false
      }
    }

    void hold()
    // The phone drops the lock when you leave the app: take it back on return, or on the next tap if it said no.
    document.addEventListener('visibilitychange', hold)
    document.addEventListener('click', hold)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', hold)
      document.removeEventListener('click', hold)
      void lock?.release().catch(() => {})
    }
  }, [on])

  const toggle = () => {
    try { localStorage.setItem(KEY, on ? '0' : '1') } catch { return }
    window.dispatchEvent(new Event(CHANGED))
  }

  return { on, supported, refused: on && refused, toggle }
}
