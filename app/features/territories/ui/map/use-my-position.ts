import { useCallback, useEffect, useRef, useState } from 'react'

import type { Bbox } from '~/features/territories/model/bbox.type'
import { type MyPositionState, myPositionAfter } from '~/features/territories/ui/map/my-position'

/**
 * The publisher's position on the map, watched only while they ask for it: the watch starts on the button press
 * (never on its own), stops on the next press and when the map leaves the page, and the readings go to the
 * state above and nowhere else — nothing is sent, stored or logged.
 */
export function useMyPosition(area: Bbox) {
  const [state, setState] = useState<MyPositionState>({ kind: 'off' })
  const watch = useRef<number | null>(null)

  const stop = useCallback(() => {
    if (watch.current != null) navigator.geolocation.clearWatch(watch.current)
    watch.current = null
  }, [])

  useEffect(() => stop, [stop])

  const toggle = useCallback(() => {
    if (watch.current != null) {
      stop()
      setState(current => myPositionAfter(current, { type: 'toggle' }, area))
      return
    }
    if (!('geolocation' in navigator)) {
      setState(current => myPositionAfter(current, { type: 'unsupported' }, area))
      return
    }
    setState(current => myPositionAfter(current, { type: 'toggle' }, area))
    watch.current = navigator.geolocation.watchPosition(
      reading =>
        setState(current =>
          myPositionAfter(
            current,
            {
              type: 'position',
              position: { lat: reading.coords.latitude, lng: reading.coords.longitude, accuracy: reading.coords.accuracy },
            },
            area,
          ),
        ),
      error => {
        // A refused permission ends the watch; a lost signal does not, the next reading may still come.
        if (error.code === error.PERMISSION_DENIED) stop()
        setState(current => myPositionAfter(current, { type: 'error', code: error.code }, area))
      },
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
    )
  }, [area, stop])

  return { state, toggle }
}
