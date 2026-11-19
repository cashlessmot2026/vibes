import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { Modal, Field, errMsg } from './ui'

const ROLE = { admin: 'Administrador', operator: 'Operario' }

export default function Staff({ me }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState(false)
  const [f, setF] = useState({ username: '', full_name: '', password: '', role: 'operator' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_list_staff')
    if (error) setNote(errMsg(error)); else setRows(data || [])
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))

  const create = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.rpc('admin_create_staff', {
      p_username: f.username, p_password: f.password, p_full_name: f.full_name, p_role: f.role
    })
    setBusy(false)
    if (error) return setErr(errMsg(error))
    setModal(false); setF({ username: '', full_name: '', password: '', role: 'operator' }); load()
  }

  const resetPw = async (u) => {
    const pw = window.prompt(`Nueva contraseña para ${u.username}:`)
    if (!pw) return
    const { error } = await supabase.rpc('admin_set_staff_password', { p_id: u.id, p_password: pw })
    setNote(error ? errMsg(error) : `Contraseña de ${u.username} actualizada`)
  }
  const del = async (u) => {
    if (!window.confirm(`¿Eliminar a ${u.username}?`)) return
    const { error } = await supabase.rpc('admin_delete_staff', { p_id: u.id })
    setNote(error ? errMsg(error) : `${u.username} eliminado`)
    load()
  }

  return (
    <>
      <div className="main-head">
        <div><h1>Operarios</h1><p>Personal que crea y termina alquileres. Entran por /admin con su usuario y contraseña.</p></div>
        <button className="btn btn-primary btn-sm" onClick={() => setModal(true)}><Plus size={16} /> Nuevo usuario</button>
      </div>
      {note && <div className="notice" style={{ marginBottom: 12 }}>{note}</div>}
      {loading ? <div className="empty"><div className="spinner" /></div> : rows.map((u) => (
        <div className="list-item" key={u.id}>
          <div className="grow">
            <div className="t">{u.full_name || u.username} <span className="tag">{u.username}</span></div>
            <div className="s">{ROLE[u.role]}</div>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => resetPw(u)}><KeyRound size={15} /> Contraseña</button>
          {u.username !== me && <button className="icon-btn" onClick={() => del(u)} aria-label="Eliminar"><Trash2 size={16} /></button>}
        </div>
      ))}
      {modal && (
        <Modal title="Nuevo usuario" onClose={() => setModal(false)}>
          <form onSubmit={create}>
            <Field label="Nombre"><input className="input" value={f.full_name} onChange={set('full_name')} /></Field>
            <Field label="Usuario" hint="3-32 caracteres: letras, números, punto o guion"><input className="input" required autoCapitalize="none" value={f.username} onChange={set('username')} /></Field>
            <Field label="Contraseña"><input className="input" required minLength={4} type="text" value={f.password} onChange={set('password')} /></Field>
            <Field label="Rol">
              <select className="select" value={f.role} onChange={set('role')}>
                <option value="operator">Operario (alquileres, vehículos, mapa)</option>
                <option value="admin">Administrador (todo)</option>
              </select>
            </Field>
            {err && <p className="err">{err}</p>}
            <div className="modal-foot">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal(false)}>Cancelar</button>
              <button className="btn btn-primary btn-sm" disabled={busy}>{busy ? 'Creando…' : 'Crear'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
