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

// Contenido del globo al tocar un marcador: { title, lines: [], href?, hrefLabel? }
const popupHtml = (p) =>
  `<div class="map-pop"><b>${esc(p.title)}</b>${(p.lines || []).filter(Boolean).map((l) => `<div>${esc(l)}</div>`).join('')}` +
  (p.href ? `<a href="${esc(p.href)}" target="_blank" rel="noreferrer">${esc(p.hrefLabel || 'Abrir en Google Maps')}</a>` : '') + '</div>'

/**
 * markers: [{ lat, lng, label?, color?, popup?, faded? }]   track: [[lat, lng], ...] (línea)
 * onMapClick(lat, lng): permite agregar puntos tocando el mapa
 */
export default function MapView({ markers = [], track = [], height = 260, fit = true, onMapClick, className = '' }) {
  const el = useRef(null)
  const map = useRef(null)
  const layer = useRef(null)
  const lastFit = useRef(null)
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
      const m = L.marker([mk.lat, mk.lng], { icon: icon(mk.color || '#e5484d', mk.label), opacity: mk.faded ? 0.75 : 1, zIndexOffset: mk.faded ? 0 : 500 }).addTo(g)
      if (mk.popup) m.bindPopup(popupHtml(mk.popup))
      if (mk.accuracy > 25 && mk.accuracy < 2000) {
        L.circle([mk.lat, mk.lng], { radius: mk.accuracy, color: mk.color, weight: 1, fillOpacity: 0.08, interactive: false }).addTo(g)
      }
      pts.push([mk.lat, mk.lng])
    })
    // Reencuadra solo cuando aparecen o desaparecen marcadores (no cada vez que se mueven),
    // para no quitarle el zoom a quien está mirando el mapa
    const fitKey = JSON.stringify([markers.map((mk) => mk.label ?? ''), track.length])
    if (fit && pts.length && fitKey !== lastFit.current) {
      lastFit.current = fitKey
      if (pts.length === 1) map.current.setView(pts[0], 16)
      else map.current.fitBounds(L.latLngBounds(pts), { padding: [30, 30], maxZoom: 17 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return <div ref={el} className={'map ' + className} style={{ height, borderRadius: 16, overflow: 'hidden', zIndex: 0 }} />
}
