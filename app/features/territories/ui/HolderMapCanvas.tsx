import { hexColors } from '@unitae/tokens'
import { MAP_ATTRIBUTION } from '@unitae/tokens/map-style'
import { MapAttribution, MapControlButton, MapControlGroup, MapControls, MapPin } from '@unitae/ui'
import { Layer, Map as MapLibreMap, Marker, Source, useMap } from '@vis.gl/react-maplibre'
import { LocateFixed } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'

import type { Bbox } from '~/features/territories/model/bbox.type'
import type { ZonePoint } from '~/features/territories/model/territory-zone'
import { baseMapFailed } from '~/features/territories/ui/map/map-state'
import { accuracyCircle, type MyPosition } from '~/features/territories/ui/map/my-position'
import { useBaseStyle } from '~/features/territories/ui/map/maplibre-base'
import { ZoneLayer } from '~/features/territories/ui/zone-editor/zone-map-layers'
import * as m from '~/i18n/paraglide/messages'
import { useDarkMode } from '~/shared/ui/hooks/use-dark-mode'

// The territory's map itself, on MapLibre: loaded only in the browser, as its own chunk. Our pins, our controls, our
// quiet base, tiles and glyphs served by the instance (map/maplibre-base). The frame around it (caption, loading and
// failure, the entrance card) is HolderTerritoryMap's.

export interface HolderMapPin {
  key: string
  entranceId: number
  number: string
  label: string
  lat: number
  lng: number
}

type LngLatBounds = [[number, number], [number, number]]

const PADDING = 48
const MAX_FIT_ZOOM = 17

function boundsOf(points: ZonePoint[]): LngLatBounds {
  const lngs = points.map(point => point.lng)
  const lats = points.map(point => point.lat)
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ]
}

interface HolderMapCanvasProps {
  tiles: string
  area: Bbox
  pins: HolderMapPin[]
  /** The territory's zone, or null when it is a list of entrances. There is always a zone or a pin. */
  zone: ZonePoint[] | null
  hoveredId: number | null
  selectedId: number | null
  selectedPoint: { lat: number; lng: number } | null
  /** The publisher's own position, when they asked for it and it falls inside the area. */
  myPosition: MyPosition | null
  /** Whether the position watch is running, waiting for its first reading or already shown. */
  positionTracking: boolean
  onTogglePosition: () => void
  onHover: (id: number | null) => void
  onSelect: (id: number) => void
  onReady: () => void
  onFail: () => void
}

export default function HolderMapCanvas({
  tiles,
  area,
  pins,
  zone,
  hoveredId,
  selectedId,
  selectedPoint,
  myPosition,
  positionTracking,
  onTogglePosition,
  onHover,
  onSelect,
  onReady,
  onFail,
}: HolderMapCanvasProps) {
  const style = useBaseStyle(tiles)
  const bounds = useMemo(() => boundsOf([...(zone ?? []), ...pins]), [zone, pins])
  const ready = useRef(false)
  // The pins arrive with the base map, as the board says, not over an empty frame.
  const [drawn, setDrawn] = useState(false)

  return (
    <>
      <MapLibreMap
        mapStyle={style}
        initialViewState={{ bounds, fitBoundsOptions: { padding: PADDING, maxZoom: MAX_FIT_ZOOM } }}
        maxBounds={[area.swLng, area.swLat, area.neLng, area.neLat]}
        dragRotate={false}
        pitchWithRotate={false}
        touchPitch={false}
        attributionControl={false}
        style={{ position: 'absolute', inset: 0 }}
        onLoad={event => event.target.touchZoomRotate.disableRotation()}
        onIdle={() => {
          if (ready.current) return
          ready.current = true
          setDrawn(true)
          onReady()
        }}
        onError={event => {
          if (baseMapFailed(event.error)) onFail()
        }}
      >
        {drawn && zone != null && <ZoneLayer zone={zone} />}
        {(drawn ? pins : []).map(pin => {
          const isSelected = pin.entranceId === selectedId
          const isHovered = pin.entranceId === hoveredId
          return (
            <Marker
              key={pin.key}
              longitude={pin.lng}
              latitude={pin.lat}
              anchor="bottom"
              style={{ zIndex: isSelected ? 3 : isHovered ? 2 : 1 }}
            >
              <MapPin
                label={pin.label}
                state={isSelected ? 'selected' : isHovered ? 'hovered' : 'idle'}
                onSelect={() => onSelect(pin.entranceId)}
                onHover={hovering => onHover(hovering ? pin.entranceId : null)}
              >
                {pin.number}
              </MapPin>
            </Marker>
          )
        })}
        {drawn && myPosition != null && <MyPositionMark position={myPosition} />}
        <Controls bounds={bounds} positionTracking={positionTracking} onTogglePosition={onTogglePosition} />
        <FollowSelection point={selectedPoint} />
        <FollowMyPosition position={myPosition} />
      </MapLibreMap>
      <MapAttribution sources={MAP_ATTRIBUTION} />
    </>
  )
}

/** Our zoom and « Recentrer », in place of the map's own controls. */
function Controls({
  bounds,
  positionTracking,
  onTogglePosition,
}: {
  bounds: LngLatBounds
  positionTracking: boolean
  onTogglePosition: () => void
}) {
  const { current: map } = useMap()
  return (
    <MapControls
      labels={{
        zoomIn: m.my_territories_map_zoom_in(),
        zoomOut: m.my_territories_map_zoom_out(),
        recenter: m.my_territories_map_recenter(),
      }}
      onZoomIn={() => map?.zoomIn()}
      onZoomOut={() => map?.zoomOut()}
      onRecenter={() => map?.fitBounds(bounds, { padding: PADDING, maxZoom: MAX_FIT_ZOOM })}
    >
      <MapControlGroup>
        <MapControlButton
          label={positionTracking ? m.my_territories_map_hide_position() : m.my_territories_map_show_position()}
          onClick={onTogglePosition}
          className={positionTracking ? 'bg-hover text-foreground' : undefined}
        >
          <LocateFixed aria-hidden="true" className={positionTracking ? 'animate-pulse' : undefined} />
        </MapControlButton>
      </MapControlGroup>
    </MapControls>
  )
}

/** The publisher's dot and the circle their accuracy allows, over the pins but under nothing they can pick. */
function MyPositionMark({ position }: { position: MyPosition }) {
  const accent = hexColors[useDarkMode() ? 'dark' : 'light'].accent
  const circle = useMemo(() => {
    const ring = accuracyCircle(position)
    return ring.length === 0
      ? null
      : { type: 'Feature' as const, properties: {}, geometry: { type: 'Polygon' as const, coordinates: [ring] } }
  }, [position])
  return (
    <>
      {circle != null && (
        <Source id="my-position-accuracy" type="geojson" data={circle}>
          <Layer id="my-position-accuracy-fill" type="fill" paint={{ 'fill-color': accent, 'fill-opacity': 0.15 }} />
          <Layer
            id="my-position-accuracy-line"
            type="line"
            paint={{ 'line-color': accent, 'line-width': 1.5, 'line-opacity': 0.6 }}
          />
        </Source>
      )}
      <Marker longitude={position.lng} latitude={position.lat} style={{ zIndex: 4, pointerEvents: 'none' }}>
        <span
          aria-hidden="true"
          className="block size-3.5 rounded-full border-2 border-white shadow-md"
          style={{ backgroundColor: accent }}
        />
      </Marker>
    </>
  )
}

/**
 * Keeps the publisher's dot in view while they walk, without fighting their hand: the map only moves once the
 * dot has left the frame, and never zooms.
 */
function FollowMyPosition({ position }: { position: MyPosition | null }) {
  const { current: map } = useMap()
  const lat = position?.lat
  const lng = position?.lng
  useEffect(() => {
    if (map == null || lat == null || lng == null) return
    if (!map.getBounds().contains([lng, lat])) map.panTo([lng, lat])
  }, [map, lat, lng])
  return null
}

/** Brings the entrance picked in the list into view when the map has been moved away from it. */
function FollowSelection({ point }: { point: { lat: number; lng: number } | null }) {
  const { current: map } = useMap()
  const lat = point?.lat
  const lng = point?.lng
  useEffect(() => {
    if (map == null || lat == null || lng == null) return
    if (!map.getBounds().contains([lng, lat])) map.panTo([lng, lat])
  }, [map, lat, lng])
  return null
}
