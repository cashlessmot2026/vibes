import { fmtAgo, fmtTime, mapsLink } from '../lib/format'

// Una posición se considera "en vivo" si llegó hace menos de 3 minutos
// (el cliente envía una cada ~20 s mientras tiene la app abierta).
export const LIVE_MS = 3 * 60 * 1000
export const LOC_COLORS = { live: '#1fae5b', stale: '#f08c00', parked: '#7b8794' }
export const LOC_LABEL = { live: 'En vivo', stale: 'Última ubicación', parked: 'Sin alquiler · última ubicación' }

/**
 * Ubicación de cada vehículo:
 *  · alquilado → posición actual del cliente (live) o la última que envió (stale)
 *  · sin alquiler → última ubicación conocida del vehículo (parked), si se pide
 */
export function vehicleLocations({ rentals, vehicles, last }, { includeParked = false, now = Date.now() } = {}) {
  const out = []
  const busy = new Set()
  for (const r of rentals) {
    if (r.status !== 'active') continue
    busy.add(r.vehicle_id)
    const p = last[r.id]
    if (!p) continue
    out.push({
      key: r.id, rental: r, plate: r.vehicles?.plate, name: r.vehicles?.name,
      lat: p.lat, lng: p.lng, accuracy: p.accuracy, at: p.recorded_at,
      state: now - new Date(p.recorded_at).getTime() < LIVE_MS ? 'live' : 'stale'
    })
  }
  if (includeParked) {
    for (const v of vehicles) {
      if (busy.has(v.id) || v.last_lat == null || v.last_lng == null) continue
      out.push({ key: v.id, rental: null, plate: v.plate, name: v.name, lat: v.last_lat, lng: v.last_lng, at: v.last_gps_at, state: 'parked' })
    }
  }
  return out
}

export function toMarkers(locs, now = Date.now()) {
  return locs.map((l) => ({
    lat: l.lat, lng: l.lng, label: l.plate, color: LOC_COLORS[l.state], accuracy: l.state === 'parked' ? 0 : l.accuracy,
    faded: l.state === 'parked',
    popup: {
      title: `${l.plate || ''} · ${l.name || ''}`,
      lines: [
        l.rental ? `Cliente: ${l.rental.client_name}` : 'Sin alquiler activo',
        `${LOC_LABEL[l.state]} · ${fmtTime(l.at)} (${fmtAgo(l.at, now)})`
      ],
      href: mapsLink(l.lat, l.lng)
    }
  }))
}
