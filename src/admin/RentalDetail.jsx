import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, KeyRound, Save } from 'lucide-react'
import { supabase } from '../lib/supabase'
import MapView from '../components/MapView'
import { Elapsed, fmtDateTime, fmtDuration, fmtTime, mapsLink, toLocalInput } from '../lib/format'
import { Modal, Field, errMsg } from './ui'

function Row({ k, children }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', borderBottom: '1px solid #eff3f7', fontSize: 14 }}>
      <span style={{ color: 'var(--muted)' }}>{k}</span>
      <span style={{ fontWeight: 600, textAlign: 'right' }}>{children}</span>
    </div>
  )
}

export default function RentalDetail({ rental: r, role, onClose, onChanged }) {
  const [points, setPoints] = useState([])
  const [due, setDue] = useState(toLocalInput(r.due_at))
  const [msg, setMsg] = useState('')
  const [newPin, setNewPin] = useState('')
  const active = r.status === 'active'

  useEffect(() => {
    let alive = true
    const load = async () => {
      const { data } = await supabase.from('gps_points').select('id, lat, lng, accuracy, recorded_at')
        .eq('rental_id', r.id).order('recorded_at').limit(5000)
      if (alive && data) setPoints(data)
    }
    load()
    const id = active ? setInterval(load, 15000) : null
    return () => { alive = false; if (id) clearInterval(id) }
  }, [r.id, active])

  const track = useMemo(() => points.map((p) => [p.lat, p.lng]), [points])
  const markers = useMemo(() => {
    if (!points.length) return []
    const first = points[0]
    const lastP = points[points.length - 1]
    const m = [{ lat: first.lat, lng: first.lng, label: 'GPS activado', color: '#1fae5b' }]
    if (points.length > 1) m.push({ lat: lastP.lat, lng: lastP.lng, label: active ? 'Ahora' : 'Final', color: '#e5484d' })
    return m
  }, [points, active])

  const saveDue = async () => {
    const { error } = await supabase.rpc('staff_set_due', { p_rental: r.id, p_due_at: new Date(due).toISOString() })
    setMsg(error ? errMsg(error) : 'Hora de devolución actualizada')
    if (!error) onChanged()
  }
  const resetPin = async () => {
    if (!window.confirm('¿Generar un PIN nuevo? El anterior dejará de funcionar.')) return
    const { data, error } = await supabase.rpc('staff_reset_pin', { p_rental: r.id })
    if (error) setMsg(errMsg(error)); else setNewPin(data)
  }

  return (
    <Modal title={`${r.vehicles?.name} · ${r.vehicles?.plate}`} onClose={onClose} wide>
      <div className="grid half" style={{ alignItems: 'start' }}>
        <div>
          <Row k="Cliente">{r.client_name}</Row>
          <Row k="Documento">{r.client_document}</Row>
          <Row k="Teléfono">{r.client_phone || '—'}</Row>
          <Row k="Atendió">{r.operator_name || '—'}</Row>
          <Row k="Inicio">{fmtDateTime(r.started_at)}</Row>
          <Row k="Devolución pactada">{fmtDateTime(r.due_at)}</Row>
          <Row k="Tiempo de uso">{active ? <Elapsed start={r.started_at} /> : fmtDuration(r.duration_seconds)}</Row>
          {!active && <Row k="Terminó">{fmtDateTime(r.ended_at)} · {r.ended_by_name || ''}</Row>}
          <Row k="GPS">{r.gps_consent ? `Activado (${points.length} puntos)` : 'No activado'}</Row>
          <Row k="Encuesta">{r.survey_done ? 'Respondida' : active ? '—' : 'Pendiente'}</Row>
          {r.notes && <Row k="Notas">{r.notes}</Row>}
          {r.fuel_notes && <Row k="Combustible">{r.fuel_notes}</Row>}

          {active && (
            <div style={{ marginTop: 14 }}>
              <Field label="Hora de devolución">
                <div style={{ display: 'flex', gap: 8 }}>
                  <input className="input" style={{ flex: 1 }} type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
                  <button className="btn btn-ghost btn-sm" onClick={saveDue}><Save size={15} /> Guardar</button>
                </div>
              </Field>
              <button className="btn btn-ghost btn-sm" onClick={resetPin}><KeyRound size={15} /> Nuevo PIN del cliente</button>
              {newPin && <p style={{ margin: '10px 0 0' }}>Nuevo PIN: <b style={{ fontSize: 24, letterSpacing: 6 }}>{newPin}</b></p>}
            </div>
          )}
          {msg && <p className="hint" style={{ marginTop: 8 }}>{msg}</p>}
          {r.fuel_photo_url && (
            <div style={{ marginTop: 14 }}>
              <div className="hint" style={{ marginBottom: 6 }}>Comprobante de combustible</div>
              <a href={r.fuel_photo_url} target="_blank" rel="noreferrer">
                <img src={r.fuel_photo_url} alt="Comprobante de combustible" style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 12 }} />
              </a>
            </div>
          )}
        </div>

        <div>
          <MapView markers={markers} track={track} height={300} />
          {!points.length && <p className="hint" style={{ marginTop: 8 }}>
            {r.gps_consent ? 'Esperando la primera posición del cliente…' : 'El cliente no activó el GPS (es opcional).'}
          </p>}
          {points.length > 0 && (
            <div style={{ maxHeight: 180, overflow: 'auto', marginTop: 10, fontSize: 13 }}>
              {[...points].reverse().map((p, i, arr) => (
                <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #eff3f7' }}>
                  <span>{fmtTime(p.recorded_at)}{i === arr.length - 1 ? ' · activación' : ''}</span>
                  <a href={mapsLink(p.lat, p.lng)} target="_blank" rel="noreferrer">
                    {p.lat.toFixed(5)}, {p.lng.toFixed(5)} <ExternalLink size={11} />
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
