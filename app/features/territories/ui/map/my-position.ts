import type { Bbox } from '~/features/territories/model/bbox.type'

// The publisher's own position on the territory map: asked for only when they press the button, shown as a dot
// with its accuracy circle, and never sent anywhere — it lives in this state and nowhere else. The map stays
// within the congregation's area, so a position outside it is reported as such instead of dragging the map out.

export interface MyPosition {
  lat: number
  lng: number
  /** The radius, in metres, the browser is confident the publisher is within. */
  accuracy: number
}

export type MyPositionState =
  | { kind: 'off' }
  | { kind: 'waiting' }
  | { kind: 'shown'; position: MyPosition; outsideArea: boolean }
  | { kind: 'refused' }
  | { kind: 'unavailable' }
  | { kind: 'unsupported' }

export type MyPositionEvent =
  | { type: 'toggle' }
  | { type: 'position'; position: MyPosition }
  | { type: 'error'; code: number }
  | { type: 'unsupported' }

/** What the frame tells the publisher about their position, when there is something to tell. */
export type MyPositionNotice = 'refused' | 'unavailable' | 'unsupported' | 'outside-area'

/**
 * The position state after an event. Pressing the button starts the watch (from off, or again after a failure)
 * and pressing it again stops it. A position or an error arriving after the watch was stopped changes nothing:
 * the browser may still deliver one last reading. Losing the signal once the dot is shown keeps the last
 * position — only a refused permission takes it away.
 */
export function myPositionAfter(state: MyPositionState, event: MyPositionEvent, area: Bbox): MyPositionState {
  switch (event.type) {
    case 'toggle':
      return state.kind === 'waiting' || state.kind === 'shown' ? { kind: 'off' } : { kind: 'waiting' }
    case 'unsupported':
      return state.kind === 'shown' ? state : { kind: 'unsupported' }
    case 'position':
      if (state.kind !== 'waiting' && state.kind !== 'shown') return state
      return { kind: 'shown', position: event.position, outsideArea: !isWithinArea(event.position, area) }
    case 'error':
      if (state.kind !== 'waiting' && state.kind !== 'shown') return state
      if (event.code === 1) return { kind: 'refused' }
      return state.kind === 'shown' ? state : { kind: 'unavailable' }
  }
}

/** Whether the position falls inside the congregation's area, the bounds the map itself stays within. */
export function isWithinArea(position: MyPosition, area: Bbox): boolean {
  return position.lat >= area.swLat && position.lat <= area.neLat && position.lng >= area.swLng && position.lng <= area.neLng
}

/** The notice to show over the map for this state, or null when the dot (or nothing) speaks for itself. */
export function myPositionNotice(state: MyPositionState): MyPositionNotice | null {
  switch (state.kind) {
    case 'refused':
    case 'unavailable':
    case 'unsupported':
      return state.kind
    case 'shown':
      return state.outsideArea ? 'outside-area' : null
    default:
      return null
  }
}

const METRES_PER_DEGREE_LAT = 111_320

/**
 * The accuracy circle as a closed ring of [lng, lat] points, for a GeoJSON polygon on the map. Empty when the
 * browser reports no usable accuracy, so the dot stands alone rather than inside a made-up circle.
 */
export function accuracyCircle(position: MyPosition, points = 64): [number, number][] {
  if (!Number.isFinite(position.accuracy) || position.accuracy <= 0) return []
  const latRadius = position.accuracy / METRES_PER_DEGREE_LAT
  const lngRadius = latRadius / Math.max(Math.cos((position.lat * Math.PI) / 180), 0.01)
  const ring: [number, number][] = []
  for (let index = 0; index <= points; index++) {
    const angle = (index / points) * 2 * Math.PI
    ring.push([position.lng + lngRadius * Math.cos(angle), position.lat + latRadius * Math.sin(angle)])
  }
  return ring
}
