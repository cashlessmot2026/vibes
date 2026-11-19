import { useMemo } from 'react'
import MapView from '../components/MapView'
import { fmtTime, mapsLink } from '../lib/format'

export default function LiveMap({ data }) {
  const { rentals, last } = data
  const active = rentals.filter((r) => r.status === 'active')

  const markers = useMemo(
    () => active.filter((r) => last[r.id]).map((r) => ({
      lat: last[r.id].lat, lng: last[r.id].lng, label: r.vehicles?.plate, color: '#0a62ae'
    })),
    [active, last]
  )

  return (
    <>
      <div className="main-head">
        <div>
          <h1>Mapa en vivo</h1>
          <p>Última posición de los vehículos cuyo cliente activó el GPS · se actualiza cada 15 s</p>
        </div>
      </div>
      <div className="card" style={{ padding: 10 }}>
        <MapView markers={markers} height={420} />
      </div>
      <div style={{ marginTop: 14 }}>
        {!active.length && <div className="card empty">No hay alquileres en curso.</div>}
        {active.map((r) => {
          const p = last[r.id]
          return (
            <div className="list-item" key={r.id}>
              <div className="grow">
                <div className="t">{r.vehicles?.name} <span className="tag">{r.vehicles?.plate}</span></div>
                <div className="s">{r.client_name}</div>
              </div>
              {p ? (
                <a className="btn btn-ghost btn-sm" href={mapsLink(p.lat, p.lng)} target="_blank" rel="noreferrer">
                  GPS {fmtTime(p.recorded_at)} · abrir en Maps
                </a>
              ) : (
                <span className="pill off">{r.gps_consent ? 'esperando posición' : 'sin GPS'}</span>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
