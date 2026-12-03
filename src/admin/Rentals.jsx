import { useMemo, useState } from 'react'
import { Plus, Square, Eye, Camera, Copy, Check, MessageCircle, Clock, MapPin, AlertTriangle } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { supabase } from '../lib/supabase'
import { uploadFile } from '../lib/files'
import { publicBaseUrl } from '../config'
import { Elapsed, defaultDue, fmtAgo, fmtDateTime, fmtDuration, fmtTime, mapsLink, useNow } from '../lib/format'
import MapView from '../components/MapView'
import { LOC_COLORS, LOC_LABEL, toMarkers, vehicleLocations } from './locations'
import { LocLegend } from './LiveMap'
import { Modal, Field, errMsg, KINDS } from './ui'
import RentalDetail from './RentalDetail'

export const clientUrl = () => `${publicBaseUrl()}#/cliente`

function waLink(phone, text) {
  let d = String(phone || '').replace(/\D/g, '')
  if (d.length === 10) d = '57' + d
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`
}

function CredentialsModal({ info, onClose }) {
  const [copied, setCopied] = useState(false)
  const text = `¡Hola ${info.name}! Tu acceso a San Andrés Vibes 🌴\nEnlace: ${clientUrl()}\nDocumento: ${info.document}\nPIN: ${info.pin}\n\nAhí verás los documentos del vehículo, el mapa y el tiempo de tu recorrido.`
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* noop */ }
  }
  return (
    <Modal title="Alquiler creado ✅" onClose={onClose}>
      <p style={{ marginTop: 0 }}>
        Entrega estos datos a <b>{info.name}</b> ({info.vehicle}). El contador ya está corriendo.
      </p>
      <div style={{ display: 'grid', gap: 14, justifyItems: 'center', textAlign: 'center', padding: '8px 0 14px' }}>
        <QRCodeSVG value={clientUrl()} size={150} />
        <div>
          <div className="hint">Documento</div>
          <div style={{ fontWeight: 700, fontSize: 18 }}>{info.document}</div>
        </div>
        <div>
          <div className="hint">PIN de acceso (solo se muestra ahora)</div>
          <div style={{ fontWeight: 800, fontSize: 40, letterSpacing: 10, fontVariantNumeric: 'tabular-nums' }}>{info.pin}</div>
        </div>
      </div>
      <div className="modal-foot" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
        <button className="btn btn-ghost btn-sm" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copiado' : 'Copiar'}</button>
        {info.phone && (
          <a className="btn btn-primary btn-sm" href={waLink(info.phone, text)} target="_blank" rel="noreferrer">
            <MessageCircle size={16} /> Enviar por WhatsApp
          </a>
        )}
        <button className="btn btn-ghost btn-sm" onClick={onClose}>Listo</button>
      </div>
    </Modal>
  )
}

function NewRentalModal({ vehicles, onClose, onCreated }) {
  const free = vehicles.filter((v) => v.active && v.status === 'available')
  const [f, setF] = useState({ vehicle: free[0]?.id || '', name: '', document: '', phone: '', due: defaultDue(), notes: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('staff_create_rental', {
      p_vehicle: f.vehicle, p_name: f.name, p_document: f.document, p_phone: f.phone,
      p_due_at: f.due ? new Date(f.due).toISOString() : null, p_notes: f.notes
    })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    const v = free.find((x) => x.id === f.vehicle)
    onCreated({
      name: f.name.trim(), document: f.document.trim(), phone: f.phone.trim(),
      pin: data?.[0]?.pin, vehicle: `${v?.name || ''} · ${v?.plate || ''}`
    })
  }

  return (
    <Modal title="Nuevo alquiler" onClose={onClose}>
      {!free.length ? (
        <p className="empty">No hay vehículos disponibles. Crea uno en la pestaña Vehículos o termina un alquiler.</p>
      ) : (
        <form onSubmit={submit}>
          <Field label="Vehículo">
            <select className="select" value={f.vehicle} onChange={set('vehicle')} required>
              {free.map((v) => <option key={v.id} value={v.id}>{v.plate} · {v.name} ({KINDS[v.kind]})</option>)}
            </select>
          </Field>
          <Field label="Nombre del cliente">
            <input className="input" required value={f.name} onChange={set('name')} autoComplete="off" />
          </Field>
          <Field label="Cédula / pasaporte" hint="Con este documento y un PIN el cliente entra a la app.">
            <input className="input" required value={f.document} onChange={set('document')} autoComplete="off" />
          </Field>
          <Field label="Teléfono">
            <input className="input" type="tel" value={f.phone} onChange={set('phone')} autoComplete="off" />
          </Field>
          <Field label="Hora pactada de devolución">
            <input className="input" type="datetime-local" required value={f.due} onChange={set('due')} />
          </Field>
          <Field label="Notas (opcional)">
            <input className="input" value={f.notes} onChange={set('notes')} />
          </Field>
          {err && <p className="err">{err}</p>}
          <div className="modal-foot">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Creando…' : 'Crear y comenzar'}</button>
          </div>
        </form>
      )}
    </Modal>
  )
}

function EndRentalModal({ rental, onClose, onDone }) {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [notes, setNotes] = useState('')
  const [noReceipt, setNoReceipt] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const pick = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }
  const canEnd = !!file || (noReceipt && notes.trim().length > 2)

  const end = async () => {
    setBusy(true); setErr('')
    try {
      let url = null
      if (file) url = (await uploadFile(`fuel/${rental.id}`, file)).url
      const { error } = await supabase.rpc('staff_end_rental', { p_rental: rental.id, p_fuel_url: url, p_fuel_notes: notes })
      if (error) throw error
      onDone()
    } catch (e) {
      setErr(errMsg(e)); setBusy(false)
    }
  }

  return (
    <Modal title="Terminar alquiler" onClose={onClose}>
      <p style={{ marginTop: 0 }}>
        <b>{rental.vehicles?.name}</b> · {rental.vehicles?.plate} — {rental.client_name}<br />
        Tiempo de uso: <b><Elapsed start={rental.started_at} /></b>
      </p>
      <div className="notice" style={{ marginBottom: 14 }}>
        El cliente debe devolver el vehículo tanqueado. Toma una foto del comprobante de combustible.
      </div>
      <label className="btn btn-ghost btn-block" style={{ marginBottom: 12 }}>
        <Camera size={18} /> {file ? 'Cambiar foto' : 'Tomar foto del comprobante'}
        <input type="file" accept="image/*" capture="environment" hidden onChange={pick} />
      </label>
      {preview && <img src={preview} alt="Comprobante" style={{ width: '100%', maxHeight: 240, objectFit: 'contain', borderRadius: 12, background: '#f0f4f8', marginBottom: 12 }} />}
      <label className="check-row">
        <input type="checkbox" checked={noReceipt} onChange={(e) => setNoReceipt(e.target.checked)} /> No hay comprobante (explicar abajo)
      </label>
      <Field label="Observaciones de combustible / estado">
        <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ej. tanque lleno, sin daños" />
      </Field>
      {err && <p className="err">{err}</p>}
      <div className="modal-foot">
        <button className="btn btn-ghost btn-sm" onClick={onClose}>Cancelar</button>
        <button className="btn btn-danger btn-sm" disabled={!canEnd || busy} onClick={end}>
          <Square size={15} /> {busy ? 'Guardando…' : 'Terminar alquiler'}
        </button>
      </div>
    </Modal>
  )
}

export default function Rentals({ data, role }) {
  const { rentals, vehicles, last, loading, error, reload } = data
  const [view, setView] = useState('active')
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState(null)
  const [ending, setEnding] = useState(null)
  const [detail, setDetail] = useState(null)
  const [q, setQ] = useState('')

  const active = useMemo(() => rentals.filter((r) => r.status === 'active'), [rentals])
  const history = useMemo(() => {
    const s = q.trim().toLowerCase()
    return rentals.filter((r) => r.status === 'ended' && (!s ||
      `${r.client_name} ${r.client_document} ${r.vehicles?.plate} ${r.vehicles?.name}`.toLowerCase().includes(s)))
  }, [rentals, q])
  const list = view === 'active' ? active : history
  const now = useNow(30000)
  const locs = useMemo(() => vehicleLocations({ rentals, vehicles, last }, { now }), [rentals, vehicles, last, now])
  const markers = useMemo(() => toMarkers(locs, now), [locs, now])
  const detailRental = detail && rentals.find((r) => r.id === detail)

  return (
    <>
      <div className="main-head">
        <div>
          <h1>Alquileres</h1>
          <p>{active.length} en curso · {vehicles.filter((v) => v.active && v.status === 'available').length} vehículos disponibles</p>
        </div>
        <div className="filters">
          <div className="seg">
            <button className={view === 'active' ? 'on' : ''} onClick={() => setView('active')}>En curso</button>
            <button className={view === 'history' ? 'on' : ''} onClick={() => setView('history')}>Historial</button>
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}><Plus size={16} /> Nuevo alquiler</button>
        </div>
      </div>

      {error && <div className="notice" style={{ marginBottom: 12 }}>{error}</div>}
      {view === 'history' && (
        <input className="input" style={{ width: '100%', marginBottom: 12 }} placeholder="Buscar por cliente, documento o placa…" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      {view === 'active' && active.length > 0 && (
        <div className="card" style={{ padding: 10, marginBottom: 14 }}>
          {markers.length ? <MapView markers={markers} height={300} /> : (
            <div className="empty" style={{ padding: 18 }}>Ningún cliente ha compartido su ubicación todavía.</div>
          )}
          {markers.length > 0 && <LocLegend />}
        </div>
      )}
      {loading && !rentals.length ? <div className="empty"><div className="spinner" />Cargando…</div> : !list.length ? (
        <div className="card empty">{view === 'active' ? 'No hay alquileres en curso.' : 'Sin resultados.'}</div>
      ) : list.map((r) => {
        const overdue = r.status === 'active' && r.due_at && new Date(r.due_at) < new Date()
        const loc = locs.find((x) => x.key === r.id)
        return (
          <div className="list-item" key={r.id}>
            <div className="grow">
              <div className="t">
                {r.vehicles?.name} <span className="tag">{r.vehicles?.plate}</span>
                {r.status === 'active' && (r.gps_consent
                  ? <span className="pill ok" style={{ marginLeft: 8 }}><MapPin size={11} /> GPS</span>
                  : <span className="pill off" style={{ marginLeft: 8 }}>sin GPS</span>)}
              </div>
              <div className="s">
                {r.client_name} · {r.client_document}{r.client_phone ? ` · ${r.client_phone}` : ''}
              </div>
              <div className="s">
                {r.status === 'active' ? (
                  <>
                    <Clock size={12} style={{ verticalAlign: -2 }} /> <b style={{ color: 'var(--ink)' }}><Elapsed start={r.started_at} /></b>
                    {' · '}devolución {fmtTime(r.due_at)}
                    {overdue && <span style={{ color: 'var(--bad)', fontWeight: 700 }}> <AlertTriangle size={12} style={{ verticalAlign: -2 }} /> vencido</span>}
                    {loc && (
                      <> · <a href={mapsLink(loc.lat, loc.lng)} target="_blank" rel="noreferrer" style={{ color: LOC_COLORS[loc.state], fontWeight: 600 }}>
                        <MapPin size={12} style={{ verticalAlign: -2 }} /> {LOC_LABEL[loc.state].toLowerCase()} {fmtAgo(loc.at, now)}
                      </a></>
                    )}
                  </>
                ) : (
                  <>{fmtDateTime(r.started_at)} → {fmtTime(r.ended_at)} · {fmtDuration(r.duration_seconds)}{r.survey_done ? ' · encuesta ✓' : ''}</>
                )}
              </div>
            </div>
            <button className="btn btn-ghost btn-sm" onClick={() => setDetail(r.id)}><Eye size={16} /> Detalle</button>
            {r.status === 'active' && (
              <button className="btn btn-danger btn-sm" onClick={() => setEnding(r)}><Square size={15} /> Terminar</button>
            )}
          </div>
        )
      })}

      {creating && (
        <NewRentalModal vehicles={vehicles} onClose={() => setCreating(false)}
          onCreated={(info) => { setCreating(false); setCreated(info); reload() }} />
      )}
      {created && <CredentialsModal info={created} onClose={() => setCreated(null)} />}
      {ending && <EndRentalModal rental={ending} onClose={() => setEnding(null)} onDone={() => { setEnding(null); reload() }} />}
      {detailRental && <RentalDetail rental={detailRental} role={role} onClose={() => setDetail(null)} onChanged={reload} />}
    </>
  )
}
