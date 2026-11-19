import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

export const SAI_CENTER = [12.5847, -81.7006] // San Andrés isla

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const icon = (color, label) =>
  L.divIcon({
    className: 'map-dot',
    html: `<i style="background:${color}"></i>${label ? `<b>${esc(label)}</b>` : ''}`,
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  })

/**
 * markers: [{ lat, lng, label?, color? }]   track: [[lat, lng], ...] (línea)
 * onMapClick(lat, lng): permite agregar puntos tocando el mapa
 */
export default function MapView({ markers = [], track = [], height = 260, fit = true, onMapClick, className = '' }) {
  const el = useRef(null)
  const map = useRef(null)
  const layer = useRef(null)
  const clickRef = useRef(onMapClick)
  clickRef.current = onMapClick

  useEffect(() => {
    const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(SAI_CENTER, 12)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(m)
    layer.current = L.layerGroup().addTo(m)
    m.on('click', (e) => clickRef.current?.(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)))
    map.current = m
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(el.current)
    return () => { ro.disconnect(); m.remove(); map.current = null }
  }, [])

  // Solo redibuja cuando cambian los datos (no en cada render), para no mover el mapa al usuario
  const key = JSON.stringify([markers, track, fit])
  useEffect(() => {
    const g = layer.current
    if (!g) return
    g.clearLayers()
    const pts = []
    if (track.length > 1) {
      L.polyline(track, { color: '#0a62ae', weight: 4, opacity: 0.8 }).addTo(g)
    }
    track.forEach((p) => pts.push(p))
    markers.forEach((mk) => {
      if (mk.lat == null || mk.lng == null) return
      L.marker([mk.lat, mk.lng], { icon: icon(mk.color || '#e5484d', mk.label) }).addTo(g)
      pts.push([mk.lat, mk.lng])
    })
    if (fit && pts.length) {
      if (pts.length === 1) map.current.setView(pts[0], 16)
      else map.current.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 17 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return <div ref={el} className={'map ' + className} style={{ height, borderRadius: 16, overflow: 'hidden', zIndex: 0 }} />
}
