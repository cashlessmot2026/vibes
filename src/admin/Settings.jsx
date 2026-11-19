import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { supabase } from '../lib/supabase'
import MapView from '../components/MapView'
import { Field, errMsg } from './ui'

async function save(key, value) {
  const { error } = await supabase.from('settings').upsert({ key, value })
  return error ? errMsg(error) : ''
}

function Card({ title, children, onSave, msg }) {
  return (
    <div className="card" style={{ marginBottom: 16 }}>
      <h3>{title}</h3>
      {children}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <button className="btn btn-primary btn-sm" onClick={onSave}><Save size={15} /> Guardar</button>
        {msg && <span className="hint">{msg}</span>}
      </div>
    </div>
  )
}

export default function Settings() {
  const [s, setS] = useState(null)
  const [msg, setMsg] = useState({})

  useEffect(() => {
    supabase.from('settings').select('*').then(({ data }) => {
      setS(Object.fromEntries((data || []).map((r) => [r.key, r.value])))
    })
  }, [])

  if (!s) return <div className="empty"><div className="spinner" /></div>

  const upd = (key, patch) => setS((x) => ({ ...x, [key]: { ...(x[key] || {}), ...patch } }))
  const persist = (key) => async () => {
    const m = await save(key, s[key] || {})
    setMsg((x) => ({ ...x, [key]: m || 'Guardado ✓' }))
  }
  const text = (key, field, label, area) => (
    <Field label={label}>
      {area
        ? <textarea value={s[key]?.[field] || ''} onChange={(e) => upd(key, { [field]: e.target.value })} />
        : <input className="input" value={s[key]?.[field] || ''} onChange={(e) => upd(key, { [field]: e.target.value })} />}
    </Field>
  )

  const pp = s.pickup_point || {}
  const ppMarker = pp.lat != null && pp.lng != null && pp.lat !== '' ? [{ lat: +pp.lat, lng: +pp.lng, label: 'Parqueadero', color: '#1fae5b' }] : []

  return (
    <>
      <div className="main-head"><div><h1>Ajustes de la app del cliente</h1><p>Textos e información que ve el cliente durante su recorrido.</p></div></div>

      <Card title="📍 Parqueadero donde se recogen los buggys" onSave={persist('pickup_point')} msg={msg.pickup_point}>
        {text('pickup_point', 'name', 'Nombre (español)')}
        {text('pickup_point', 'name_en', 'Nombre (inglés)')}
        {text('pickup_point', 'note', 'Indicaciones (español)')}
        {text('pickup_point', 'note_en', 'Indicaciones (inglés)')}
        {text('pickup_point', 'url', 'Enlace de Google Maps (opcional)')}
        <Field label="Ubicación: toca el mapa para marcarla" hint={ppMarker.length ? `${pp.lat}, ${pp.lng}` : 'Sin ubicación marcada'}>
          <MapView markers={ppMarker} height={240} fit={!!ppMarker.length}
            onMapClick={(lat, lng) => upd('pickup_point', { lat, lng })} />
        </Field>
      </Card>

      <Card title="🆘 Mecánico de emergencia" onSave={persist('mechanic')} msg={msg.mechanic}>
        {text('mechanic', 'phone', 'Teléfono / WhatsApp (con indicativo)')}
        {text('mechanic', 'es', 'Descripción y tarifa (español)', true)}
        {text('mechanic', 'en', 'Descripción y tarifa (inglés)', true)}
      </Card>

      <Card title="🚘 Devolución del vehículo" onSave={persist('return_info')} msg={msg.return_info}>
        {text('return_info', 'es', 'Texto (español)', true)}
        {text('return_info', 'en', 'Texto (inglés)', true)}
      </Card>

      <Card title="🛑 Reglas de parqueo" onSave={persist('parking_rules')} msg={msg.parking_rules}>
        {text('parking_rules', 'es', 'Texto (español)', true)}
        {text('parking_rules', 'en', 'Texto (inglés)', true)}
      </Card>
    </>
  )
}
