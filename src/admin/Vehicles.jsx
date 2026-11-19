import { useEffect, useState } from 'react'
import { ExternalLink, FileText, Link2, Pencil, Plus, Trash2, Upload } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { removeFile, uploadFile } from '../lib/files'
import { Modal, Field, errMsg, KINDS, STATUS_LABEL, STATUS_PILL } from './ui'

function Docs({ vehicle }) {
  const [docs, setDocs] = useState([])
  const [title, setTitle] = useState('')
  const [link, setLink] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const load = async () => {
    const { data } = await supabase.from('vehicle_docs').select('*').eq('vehicle_id', vehicle.id).order('created_at')
    setDocs(data || [])
  }
  useEffect(() => { load() }, [vehicle.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (e) => {
    e.preventDefault()
    if (!file && !link.trim()) return setErr('Sube un archivo o pega un enlace.')
    setBusy(true); setErr('')
    try {
      let url = link.trim(), path = null
      if (file) ({ url, path } = await uploadFile(`docs/${vehicle.id}`, file))
      const { error } = await supabase.from('vehicle_docs').insert({ vehicle_id: vehicle.id, title: title.trim(), url, path })
      if (error) throw error
      setTitle(''); setLink(''); setFile(null)
      await load()
    } catch (e2) {
      setErr(errMsg(e2) + (file ? ' (si falla la subida, pega un enlace de Drive)' : ''))
    }
    setBusy(false)
  }

  const del = async (d) => {
    if (!window.confirm(`¿Eliminar "${d.title}"?`)) return
    await supabase.from('vehicle_docs').delete().eq('id', d.id)
    removeFile(d.path).catch(() => {})
    load()
  }

  return (
    <div style={{ marginTop: 18 }}>
      <h3 style={{ margin: '0 0 8px', fontSize: 15 }}>Documentos del vehículo</h3>
      <p className="hint" style={{ marginTop: 0 }}>Solo el admin puede editarlos. El cliente ve únicamente los de su vehículo asignado.</p>
      {vehicle.drive_folder_url && (
        <a className="btn btn-ghost btn-sm" href={vehicle.drive_folder_url} target="_blank" rel="noreferrer" style={{ marginBottom: 10 }}>
          <ExternalLink size={15} /> Carpeta de Drive
        </a>
      )}
      {docs.map((d) => (
        <div className="list-item" key={d.id}>
          <FileText size={18} color="var(--blue)" />
          <div className="grow"><div className="t">{d.title}</div></div>
          <a className="icon-btn" href={d.url} target="_blank" rel="noreferrer" aria-label="Abrir"><ExternalLink size={16} /></a>
          <button className="icon-btn" onClick={() => del(d)} aria-label="Eliminar"><Trash2 size={16} /></button>
        </div>
      ))}
      <form onSubmit={add} className="tr-box" style={{ marginTop: 12 }}>
        <Field label="Nombre del documento"><input className="input" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="SOAT, Tecnomecánica, Matrícula…" /></Field>
        <label className="btn btn-ghost btn-sm" style={{ marginBottom: 10 }}>
          <Upload size={15} /> {file ? file.name : 'Subir foto o PDF'}
          <input type="file" accept="image/*,application/pdf" hidden onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        <Field label="…o pega un enlace (Drive)">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Link2 size={16} />
            <input className="input" style={{ flex: 1 }} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://drive.google.com/…" />
          </div>
        </Field>
        {err && <p className="err">{err}</p>}
        <button className="btn btn-primary btn-sm" disabled={busy}><Plus size={15} /> {busy ? 'Guardando…' : 'Agregar documento'}</button>
      </form>
    </div>
  )
}

function VehicleModal({ vehicle, isAdmin, onClose, onSaved }) {
  const editing = !!vehicle
  const [f, setF] = useState({
    plate: vehicle?.plate || '', name: vehicle?.name || '', kind: vehicle?.kind || 'buggy',
    notes: vehicle?.notes || '', drive_folder_url: vehicle?.drive_folder_url || '',
    status: vehicle?.status || 'available', active: vehicle?.active ?? true
  })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const row = {
      plate: f.plate.trim().toUpperCase().replace(/\s/g, ''), name: f.name.trim(), kind: f.kind,
      notes: f.notes.trim() || null, drive_folder_url: f.drive_folder_url.trim() || null
    }
    if (editing && isAdmin) {
      row.active = f.active
      if (vehicle.status !== 'rented') row.status = f.status
    }
    const { error } = editing
      ? await supabase.from('vehicles').update(row).eq('id', vehicle.id)
      : await supabase.from('vehicles').insert(row)
    setBusy(false)
    if (error) return setErr(errMsg(error))
    onSaved()
  }

  return (
    <Modal title={editing ? `Editar ${vehicle.plate}` : 'Nuevo vehículo'} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Placa"><input className="input" required value={f.plate} onChange={set('plate')} autoCapitalize="characters" /></Field>
        <Field label="Nombre / referencia"><input className="input" required value={f.name} onChange={set('name')} placeholder="Ej. Buggy rojo 4 puestos" /></Field>
        <Field label="Tipo">
          <select className="select" value={f.kind} onChange={set('kind')}>
            {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Carpeta de Drive (opcional)"><input className="input" value={f.drive_folder_url} onChange={set('drive_folder_url')} placeholder="https://drive.google.com/drive/folders/…" /></Field>
        <Field label="Notas"><input className="input" value={f.notes} onChange={set('notes')} /></Field>
        {editing && isAdmin && (
          <>
            {vehicle.status !== 'rented' && (
              <Field label="Estado">
                <select className="select" value={f.status} onChange={set('status')}>
                  <option value="available">Disponible</option>
                  <option value="maintenance">Mantenimiento</option>
                </select>
              </Field>
            )}
            <label className="check-row"><input type="checkbox" checked={f.active} onChange={(e) => setF((s) => ({ ...s, active: e.target.checked }))} /> Activo (visible al crear alquileres)</label>
          </>
        )}
        {err && <p className="err">{err}</p>}
        <div className="modal-foot">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
      {editing && isAdmin && <Docs vehicle={vehicle} />}
    </Modal>
  )
}

export default function Vehicles({ data, role }) {
  const { vehicles, reload } = data
  const isAdmin = role === 'admin'
  const [modal, setModal] = useState(null) // null | 'new' | vehicle

  return (
    <>
      <div className="main-head">
        <div>
          <h1>Vehículos</h1>
          <p>{vehicles.length} registrados · {vehicles.filter((v) => v.status === 'available' && v.active).length} disponibles</p>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => setModal('new')}><Plus size={16} /> Nuevo vehículo</button>
      </div>
      {vehicles.map((v) => (
        <div className={'list-item' + (v.active ? '' : ' dim')} key={v.id}>
          <div className="grow">
            <div className="t">{v.name} <span className="tag">{v.plate}</span></div>
            <div className="s">{KINDS[v.kind]}{v.notes ? ` · ${v.notes}` : ''}</div>
          </div>
          <span className={'pill ' + STATUS_PILL[v.status]}>{STATUS_LABEL[v.status]}</span>
          {isAdmin && <button className="btn btn-ghost btn-sm" onClick={() => setModal(v)}><Pencil size={15} /> Editar / docs</button>}
        </div>
      ))}
      {modal && (
        <VehicleModal vehicle={modal === 'new' ? null : modal} isAdmin={isAdmin}
          onClose={() => setModal(null)} onSaved={() => { setModal(null); reload() }} />
      )}
    </>
  )
}
