import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import MapView from '../components/MapView'
import { Modal, Field, errMsg } from './ui'

export const CATEGORIES = {
  parking: 'Parqueadero', gas: 'Gasolinera', restaurant: 'Restaurante', food: 'Comida / desayuno',
  beach: 'Club de playa', bar: 'Bar', other: 'Otro'
}

function PlaceModal({ place, onClose, onSaved }) {
  const [f, setF] = useState({
    category: place?.category || 'restaurant', name: place?.name || '', name_en: place?.name_en || '',
    url: place?.url || '', phone: place?.phone || '', lat: place?.lat ?? '', lng: place?.lng ?? '',
    notes: place?.notes || '', notes_en: place?.notes_en || '', active: place?.active ?? true
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const marker = f.lat !== '' && f.lng !== '' ? [{ lat: +f.lat, lng: +f.lng, color: '#e5484d' }] : []

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const row = {
      category: f.category, name: f.name.trim(), name_en: f.name_en.trim() || null,
      url: f.url.trim() || null, phone: f.phone.trim() || null,
      lat: f.lat === '' ? null : +f.lat, lng: f.lng === '' ? null : +f.lng,
      notes: f.notes.trim() || null, notes_en: f.notes_en.trim() || null, active: f.active
    }
    const { error } = place
      ? await supabase.from('places').update(row).eq('id', place.id)
      : await supabase.from('places').insert(row)
    setBusy(false)
    if (error) return setErr(errMsg(error))
    onSaved()
  }

  return (
    <Modal title={place ? 'Editar lugar' : 'Nuevo lugar'} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Categoría">
          <select className="select" value={f.category} onChange={set('category')}>
            {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Nombre (español)"><input className="input" required value={f.name} onChange={set('name')} /></Field>
        <Field label="Nombre (inglés)"><input className="input" value={f.name_en} onChange={set('name_en')} /></Field>
        <Field label="Enlace de Google Maps" hint="Puede ser un lugar o una lista de lugares."><input className="input" value={f.url} onChange={set('url')} /></Field>
        <Field label="Teléfono"><input className="input" value={f.phone} onChange={set('phone')} /></Field>
        <Field label="Ubicación (opcional): toca el mapa">
          <MapView markers={marker} height={200} fit={false} onMapClick={(lat, lng) => setF((s) => ({ ...s, lat, lng }))} />
          <span className="hint">{f.lat !== '' ? `${f.lat}, ${f.lng}` : 'Sin ubicación'}</span>
        </Field>
        <Field label="Notas (español)"><input className="input" value={f.notes} onChange={set('notes')} /></Field>
        <Field label="Notas (inglés)"><input className="input" value={f.notes_en} onChange={set('notes_en')} /></Field>
        <label className="check-row"><input type="checkbox" checked={f.active} onChange={(e) => setF((s) => ({ ...s, active: e.target.checked }))} /> Visible para los clientes</label>
        {err && <p className="err">{err}</p>}
        <div className="modal-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  )
}

function RouteModal({ route, onClose, onSaved }) {
  const [f, setF] = useState({
    name: route?.name || '', name_en: route?.name_en || '', description: route?.description || '',
    description_en: route?.description_en || '', maps_url: route?.maps_url || '', active: route?.active ?? true
  })
  const [points, setPoints] = useState(Array.isArray(route?.points) ? route.points : [])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))
  const markers = useMemo(() => points.map((p, i) => ({ lat: p.lat, lng: p.lng, label: String(i + 1), color: '#0a62ae' })), [points])
  const track = useMemo(() => points.map((p) => [p.lat, p.lng]), [points])

  const addPoint = (lat, lng) => setPoints((ps) => [...ps, { name: `Punto ${ps.length + 1}`, lat, lng }])
  const move = (i, d) => setPoints((ps) => {
    const a = [...ps]; const j = i + d
    if (j < 0 || j >= a.length) return ps
    ;[a[i], a[j]] = [a[j], a[i]]
    return a
  })

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const row = {
      name: f.name.trim(), name_en: f.name_en.trim() || null, description: f.description.trim() || null,
      description_en: f.description_en.trim() || null, maps_url: f.maps_url.trim() || null, active: f.active, points
    }
    const { error } = route
      ? await supabase.from('routes').update(row).eq('id', route.id)
      : await supabase.from('routes').insert(row)
    setBusy(false)
    if (error) return setErr(errMsg(error))
    onSaved()
  }

  return (
    <Modal title={route ? 'Editar ruta' : 'Nueva ruta'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="grid half" style={{ alignItems: 'start' }}>
          <div>
            <Field label="Nombre (español)"><input className="input" required value={f.name} onChange={set('name')} /></Field>
            <Field label="Nombre (inglés)"><input className="input" value={f.name_en} onChange={set('name_en')} /></Field>
            <Field label="Descripción (español)"><input className="input" value={f.description} onChange={set('description')} /></Field>
            <Field label="Descripción (inglés)"><input className="input" value={f.description_en} onChange={set('description_en')} /></Field>
            <Field label="Enlace de la ruta en Google Maps" hint="Recomendado: en Google Maps la ruta sí aparece en orden.">
              <input className="input" value={f.maps_url} onChange={set('maps_url')} />
            </Field>
            <label className="check-row"><input type="checkbox" checked={f.active} onChange={(e) => setF((s) => ({ ...s, active: e.target.checked }))} /> Visible para los clientes</label>
          </div>
          <div>
            <Field label="Puntos GPS de la ruta" hint="Toca el mapa para agregar un punto al final.">
              <MapView markers={markers} track={track} height={260} fit={false} onMapClick={addPoint} />
            </Field>
            {points.map((p, i) => (
              <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
                <b style={{ width: 22 }}>{i + 1}</b>
                <input className="input" style={{ flex: 1, minWidth: 0 }} value={p.name}
                  onChange={(e) => setPoints((ps) => ps.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <button type="button" className="icon-btn" onClick={() => move(i, -1)} aria-label="Subir"><ArrowUp size={15} /></button>
                <button type="button" className="icon-btn" onClick={() => move(i, 1)} aria-label="Bajar"><ArrowDown size={15} /></button>
                <button type="button" className="icon-btn" onClick={() => setPoints((ps) => ps.filter((_, j) => j !== i))} aria-label="Quitar"><Trash2 size={15} /></button>
              </div>
            ))}
          </div>
        </div>
        {err && <p className="err">{err}</p>}
        <div className="modal-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Places() {
  const [tab, setTab] = useState('places')
  const [places, setPlaces] = useState([])
  const [routes, setRoutes] = useState([])
  const [modal, setModal] = useState(null)
  const [note, setNote] = useState('')

  const load = useCallback(async () => {
    const [p, r] = await Promise.all([
      supabase.from('places').select('*').order('position').order('name'),
      supabase.from('routes').select('*').order('position').order('name')
    ])
    if (p.error || r.error) setNote(errMsg(p.error || r.error))
    setPlaces(p.data || []); setRoutes(r.data || [])
  }, [])
  useEffect(() => { load() }, [load])

  const del = async (table, row) => {
    if (!window.confirm(`¿Eliminar "${row.name}"?`)) return
    const { error } = await supabase.from(table).delete().eq('id', row.id)
    if (error) setNote(errMsg(error))
    load()
  }
  const saved = () => { setModal(null); load() }

  return (
    <>
      <div className="main-head">
        <div><h1>Lugares y rutas</h1><p>Lo que el cliente ve en su app: restaurantes, bares, gasolineras y rutas sugeridas.</p></div>
        <div className="filters">
          <div className="seg">
            <button className={tab === 'places' ? 'on' : ''} onClick={() => setTab('places')}>Lugares</button>
            <button className={tab === 'routes' ? 'on' : ''} onClick={() => setTab('routes')}>Rutas</button>
          </div>
          <button className="btn btn-primary btn-sm" onClick={() => setModal({ type: tab, row: null })}><Plus size={16} /> {tab === 'places' ? 'Nuevo lugar' : 'Nueva ruta'}</button>
        </div>
      </div>
      {note && <div className="notice" style={{ marginBottom: 12 }}>{note}</div>}

      {tab === 'places' ? places.map((p) => (
        <div className={'list-item' + (p.active ? '' : ' dim')} key={p.id}>
          <div className="grow">
            <div className="t">{p.name}</div>
            <div className="s">{CATEGORIES[p.category]}{p.url ? ' · con enlace' : ''}{p.lat != null ? ' · con GPS' : ''}</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'places', row: p })}><Pencil size={15} /> Editar</button>
          <button className="icon-btn" onClick={() => del('places', p)} aria-label="Eliminar"><Trash2 size={16} /></button>
        </div>
      )) : routes.map((r) => (
        <div className={'list-item' + (r.active ? '' : ' dim')} key={r.id}>
          <div className="grow">
            <div className="t">{r.name}</div>
            <div className="s">{(r.points || []).length} puntos GPS{r.maps_url ? ' · enlace de Maps' : ''}</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => setModal({ type: 'routes', row: r })}><Pencil size={15} /> Editar</button>
          <button className="icon-btn" onClick={() => del('routes', r)} aria-label="Eliminar"><Trash2 size={16} /></button>
        </div>
      ))}

      {modal?.type === 'places' && <PlaceModal place={modal.row} onClose={() => setModal(null)} onSaved={saved} />}
      {modal?.type === 'routes' && <RouteModal route={modal.row} onClose={() => setModal(null)} onSaved={saved} />}
    </>
  )
}
