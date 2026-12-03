import { useMemo, useState } from 'react'
import { MapPin, RefreshCw } from 'lucide-react'
import MapView from '../components/MapView'
import { fmtAgo, fmtTime, mapsLink, useNow } from '../lib/format'
import { LOC_COLORS, LOC_LABEL, toMarkers, vehicleLocations } from './locations'

export function LocLegend({ parked }) {
  return (
    <div className="loc-legend">
      <span><i style={{ background: LOC_COLORS.live }} />En vivo (menos de 3 min)</span>
      <span><i style={{ background: LOC_COLORS.stale }} />Última ubicación del cliente</span>
      {parked && <span><i style={{ background: LOC_COLORS.parked }} />Sin alquiler · última ubicación</span>}
    </div>
  )
}

export default function LiveMap({ data }) {
  const { rentals, vehicles, last, reload } = data
  const now = useNow(30000)
  const [showParked, setShowParked] = useState(true)
  const active = useMemo(() => rentals.filter((r) => r.status === 'active'), [rentals])

  const locs = useMemo(() => vehicleLocations(data, { includeParked: showParked, now }), [data, showParked, now])
  const markers = useMemo(() => toMarkers(locs, now), [locs, now])
  const parked = locs.filter((l) => l.state === 'parked')

  return (
    <>
      <div className="main-head">
        <div>
          <h1>Mapa de vehículos</h1>
          <p>Ubicación actual o última conocida de cada vehículo (la del cliente que lo usa) · se actualiza cada 15 s</p>
        </div>
        <div className="filters">
          <label className="check-row" style={{ margin: 0 }}>
            <input type="checkbox" checked={showParked} onChange={(e) => setShowParked(e.target.checked)} /> Ver vehículos sin alquiler
          </label>
          <button className="icon-btn" title="Actualizar" onClick={reload}><RefreshCw size={18} /></button>
        </div>
      </div>
      <div className="card" style={{ padding: 10 }}>
        <MapView markers={markers} height="min(62vh, 520px)" />
        <LocLegend parked={showParked} />
      </div>

      <h3 style={{ margin: '18px 2px 10px', fontSize: 15 }}>Vehículos en uso ({active.length})</h3>
      {!active.length && <div className="card empty">No hay alquileres en curso.</div>}
      {active.map((r) => {
        const l = locs.find((x) => x.key === r.id)
        return (
          <div className="list-item" key={r.id}>
            <div className="grow">
              <div className="t">{r.vehicles?.name} <span className="tag">{r.vehicles?.plate}</span></div>
              <div className="s">{r.client_name}{l ? ` · ${LOC_LABEL[l.state]} ${fmtTime(l.at)} (${fmtAgo(l.at, now)})` : ''}</div>
            </div>
            {l ? (
              <a className="btn btn-ghost btn-sm" href={mapsLink(l.lat, l.lng)} target="_blank" rel="noreferrer">
                <MapPin size={15} color={LOC_COLORS[l.state]} /> Abrir en Maps
              </a>
            ) : (
              <span className="pill off">{r.gps_consent ? 'esperando posición' : 'cliente sin GPS'}</span>
            )}
          </div>
        )
      })}

      {showParked && parked.length > 0 && (
        <>
          <h3 style={{ margin: '18px 2px 10px', fontSize: 15 }}>Sin alquiler · última ubicación conocida ({parked.length})</h3>
          {parked.map((l) => (
            <div className="list-item dim" key={l.key}>
              <div className="grow">
                <div className="t">{l.name} <span className="tag">{l.plate}</span></div>
                <div className="s">{fmtTime(l.at)} ({fmtAgo(l.at, now)})</div>
              </div>
              <a className="btn btn-ghost btn-sm" href={mapsLink(l.lat, l.lng)} target="_blank" rel="noreferrer"><MapPin size={15} /> Abrir en Maps</a>
            </div>
          ))}
        </>
      )}
      {!vehicles.some((v) => 'last_lat' in v) && vehicles.length > 0 && (
        <div className="notice" style={{ marginTop: 14 }}>
          Para guardar la última ubicación de cada vehículo ejecuta otra vez <b>supabase/rental.sql</b> en Supabase → SQL Editor.
        </div>
      )}
    </>
  )
}
