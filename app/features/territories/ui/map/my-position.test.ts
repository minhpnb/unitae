import { describe, expect, it } from 'vitest'

import type { Bbox } from '~/features/territories/model/bbox.type'

import { accuracyCircle, isWithinArea, type MyPosition, type MyPositionState, myPositionAfter, myPositionNotice } from './my-position'

const area: Bbox = { swLat: 48.8, swLng: 2.25, neLat: 48.9, neLng: 2.45 }
const inside: MyPosition = { lat: 48.85, lng: 2.35, accuracy: 12 }
const outside: MyPosition = { lat: 48.95, lng: 2.35, accuracy: 12 }

describe('myPositionAfter', () => {
  it('starts waiting when the button is pressed, and stops when it is pressed again', () => {
    expect(myPositionAfter({ kind: 'off' }, { type: 'toggle' }, area)).toEqual({ kind: 'waiting' })
    expect(myPositionAfter({ kind: 'waiting' }, { type: 'toggle' }, area)).toEqual({ kind: 'off' })
    expect(myPositionAfter({ kind: 'shown', position: inside, outsideArea: false }, { type: 'toggle' }, area)).toEqual({
      kind: 'off',
    })
  })

  it('shows the position once it arrives, and follows the updates', () => {
    const shown = myPositionAfter({ kind: 'waiting' }, { type: 'position', position: inside }, area)
    expect(shown).toEqual({ kind: 'shown', position: inside, outsideArea: false })
    const moved = { ...inside, lat: 48.86 }
    expect(myPositionAfter(shown, { type: 'position', position: moved }, area)).toEqual({
      kind: 'shown',
      position: moved,
      outsideArea: false,
    })
  })

  it('marks a position outside the congregation area instead of moving the map there', () => {
    expect(myPositionAfter({ kind: 'waiting' }, { type: 'position', position: outside }, area)).toEqual({
      kind: 'shown',
      position: outside,
      outsideArea: true,
    })
  })

  it('ignores a reading that arrives after the watch was stopped', () => {
    expect(myPositionAfter({ kind: 'off' }, { type: 'position', position: inside }, area)).toEqual({ kind: 'off' })
    expect(myPositionAfter({ kind: 'off' }, { type: 'error', code: 1 }, area)).toEqual({ kind: 'off' })
  })

  it('tells a refused permission apart from an unavailable position', () => {
    expect(myPositionAfter({ kind: 'waiting' }, { type: 'error', code: 1 }, area)).toEqual({ kind: 'refused' })
    expect(myPositionAfter({ kind: 'waiting' }, { type: 'error', code: 2 }, area)).toEqual({ kind: 'unavailable' })
    expect(myPositionAfter({ kind: 'waiting' }, { type: 'error', code: 3 }, area)).toEqual({ kind: 'unavailable' })
  })

  it('keeps the last position through a lost signal, but not through a refused permission', () => {
    const shown: MyPositionState = { kind: 'shown', position: inside, outsideArea: false }
    expect(myPositionAfter(shown, { type: 'error', code: 2 }, area)).toEqual(shown)
    expect(myPositionAfter(shown, { type: 'error', code: 1 }, area)).toEqual({ kind: 'refused' })
  })

  it('lets the publisher try again after a failure', () => {
    expect(myPositionAfter({ kind: 'refused' }, { type: 'toggle' }, area)).toEqual({ kind: 'waiting' })
    expect(myPositionAfter({ kind: 'unsupported' }, { type: 'toggle' }, area)).toEqual({ kind: 'waiting' })
  })

  it('reports a browser without geolocation', () => {
    expect(myPositionAfter({ kind: 'off' }, { type: 'unsupported' }, area)).toEqual({ kind: 'unsupported' })
  })
})

describe('isWithinArea', () => {
  it('holds the edges of the area inside, and the rest outside', () => {
    expect(isWithinArea(inside, area)).toBe(true)
    expect(isWithinArea({ ...inside, lat: area.neLat, lng: area.swLng }, area)).toBe(true)
    expect(isWithinArea(outside, area)).toBe(false)
    expect(isWithinArea({ ...inside, lng: 2.5 }, area)).toBe(false)
  })
})

describe('myPositionNotice', () => {
  it('speaks only when there is something to say', () => {
    expect(myPositionNotice({ kind: 'off' })).toBeNull()
    expect(myPositionNotice({ kind: 'waiting' })).toBeNull()
    expect(myPositionNotice({ kind: 'shown', position: inside, outsideArea: false })).toBeNull()
    expect(myPositionNotice({ kind: 'shown', position: outside, outsideArea: true })).toBe('outside-area')
    expect(myPositionNotice({ kind: 'refused' })).toBe('refused')
    expect(myPositionNotice({ kind: 'unavailable' })).toBe('unavailable')
    expect(myPositionNotice({ kind: 'unsupported' })).toBe('unsupported')
  })
})

describe('accuracyCircle', () => {
  it('draws a closed ring around the position, sized by the accuracy', () => {
    const ring = accuracyCircle({ lat: 48.85, lng: 2.35, accuracy: 111.32 })
    expect(ring).toHaveLength(65)
    expect(ring[0]).toEqual(ring[64])
    // 111.32 m is a thousandth of a degree of latitude: the ring reaches that far north and south.
    const lats = ring.map(([, lat]) => lat)
    expect(Math.max(...lats)).toBeCloseTo(48.851, 6)
    expect(Math.min(...lats)).toBeCloseTo(48.849, 6)
  })

  it('draws nothing when the browser reports no usable accuracy', () => {
    expect(accuracyCircle({ ...inside, accuracy: 0 })).toEqual([])
    expect(accuracyCircle({ ...inside, accuracy: Number.NaN })).toEqual([])
  })
})
