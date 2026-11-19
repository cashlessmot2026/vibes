import { useEffect, useState } from 'react'
import { BarChart3, LogOut, MessageSquareText, ListChecks, QrCode, Trophy, ExternalLink, Timer, MapPinned, Car, Users, Route, Settings as SettingsIcon } from 'lucide-react'
import { supabase, getAdminSession, setAdminSession } from '../lib/supabase'
import { asset } from '../config'
import { Overview, Ranking, Comments } from './Dashboard'
import Questions from './Questions'
import Workers from './Workers'
import { useAdminData } from './useData'
import { useRentalData } from './rentalData'
import Rentals from './Rentals'
import LiveMap from './LiveMap'
import Vehicles from './Vehicles'
import Staff from './Staff'
import Places from './Places'
import Settings from './Settings'

const OPS_TABS = [
  { id: 'alquileres', label: 'Alquileres', icon: Timer },
  { id: 'mapa', label: 'Mapa', icon: MapPinned },
  { id: 'vehiculos', label: 'Vehículos', icon: Car }
]
const ADMIN_TABS = [
  { id: 'operarios', label: 'Operarios', icon: Users },
  { id: 'lugares', label: 'Lugares y rutas', icon: Route },
  { id: 'ajustes', label: 'Ajustes', icon: SettingsIcon },
  { id: 'resumen', label: 'Resumen', icon: BarChart3 },
  { id: 'ranking', label: 'Ranking QR', icon: Trophy },
  { id: 'comentarios', label: 'Comentarios', icon: MessageSquareText },
  { id: 'preguntas', label: 'Preguntas', icon: ListChecks },
  { id: 'qr', label: 'Equipo y QR', icon: QrCode }
]
const SURVEY_TABS = ['resumen', 'ranking', 'comentarios', 'preguntas', 'qr']

// Las vistas de la encuesta cargan sus propios datos solo cuando se abren
function SurveyView({ tab }) {
  const data = useAdminData()
  return {
    resumen: <Overview data={data} />,
    ranking: <Ranking data={data} />,
    comentarios: <Comments data={data} />,
    preguntas: <Questions onChange={data.reload} />,
    qr: <Workers onChange={data.reload} />
  }[tab]
}

function Login({ onLogin }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('admin_login', { p_username: username.trim(), p_password: password })
    setBusy(false)
    if (error) {
      const m = error.message || ''
      setErr(m.includes('locked') ? 'Demasiados intentos. Espera 15 minutos.'
        : m.includes('invalid_credentials') ? 'Usuario o contraseña incorrectos'
        : 'No se pudo conectar con el servidor')
      return
    }
    const s = data?.[0]
    if (!s?.token) return setErr('Usuario o contraseña incorrectos')
    setAdminSession(s)
    onLogin(s)
  }

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <img src={asset('logo.png')} alt="San Andrés Vibes" />
        <h1>Panel de operaciones</h1>
        <p>Alquileres · vehículos · encuestas</p>
        <div className="field">
          <label htmlFor="us">Usuario</label>
          <input id="us" className="input" autoComplete="username" autoCapitalize="none" required value={username} onChange={(e) => setUsername(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pw">Contraseña</label>
          <input id="pw" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {err && <p className="err" style={{ textAlign: 'left', margin: '0 0 12px' }}>{err}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar'}</button>
      </form>
    </div>
  )
}

function Panel({ session, onLogout }) {
  const role = session.role || 'operator'
  const isAdmin = role === 'admin'
  const TABS = isAdmin ? [...OPS_TABS, ...ADMIN_TABS] : OPS_TABS
  const [tab, setTab] = useState(() => {
    try {
      const t = localStorage.getItem('sav-admin-tab')
      return TABS.some((x) => x.id === t) ? t : 'alquileres'
    } catch { return 'alquileres' }
  })
  const rentalData = useRentalData()
  const go = (id) => {
    setTab(id)
    try { localStorage.setItem('sav-admin-tab', id) } catch { /* noop */ }
    window.scrollTo(0, 0)
  }

  let view
  if (SURVEY_TABS.includes(tab)) view = <SurveyView tab={tab} />
  else if (tab === 'alquileres') view = <Rentals data={rentalData} role={role} />
  else if (tab === 'mapa') view = <LiveMap data={rentalData} />
  else if (tab === 'vehiculos') view = <Vehicles data={rentalData} role={role} />
  else if (tab === 'operarios') view = <Staff me={session.username} />
  else if (tab === 'lugares') view = <Places />
  else if (tab === 'ajustes') view = <Settings />

  return (
    <div className="admin">
      <aside className="side">
        <img src={asset('logo-white.png')} alt="San Andrés Vibes" />
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => go(t.id)}>
            <t.icon size={19} /> {t.label}
          </button>
        ))}
        <div className="grow" />
        <button onClick={() => window.open(asset('#/cliente'), '_blank')}><ExternalLink size={19} /> App del cliente</button>
        <div className="who">{session.full_name || session.username} · {isAdmin ? 'admin' : 'operario'}</div>
        <button onClick={onLogout}><LogOut size={19} /> Cerrar sesión</button>
      </aside>
      <main className="main">{view}</main>
      <nav className="mobile-nav">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => go(t.id)}>
            <t.icon size={21} /> {t.label}
          </button>
        ))}
        <button onClick={onLogout}><LogOut size={21} /> Salir</button>
      </nav>
    </div>
  )
}

export default function AdminApp() {
  const [session, setSession] = useState(() => getAdminSession())
  const [checked, setChecked] = useState(false)

  useEffect(() => { document.title = 'Panel · San Andrés Vibes' }, [])

  // Verifica que el token siga siendo válido en el servidor
  useEffect(() => {
    if (!session) { setChecked(true); return }
    supabase.rpc('staff_role').then(({ data, error }) => {
      if (!error && !data) { setAdminSession(null); setSession(null) }
      else if (!error && data !== session.role) {
        const next = { ...session, role: data }
        setAdminSession(next)
        setSession(next)
        return
      }
      setChecked(true)
    })
  }, [session])

  const logout = async () => {
    await supabase.rpc('admin_logout')
    setAdminSession(null)
    setSession(null)
  }

  if (!checked) return <div className="center-msg"><div><div className="spinner" />Cargando…</div></div>
  if (!session) return <Login onLogin={(s) => { setChecked(false); setSession(s) }} />
  return <Panel session={session} onLogout={logout} />
}
