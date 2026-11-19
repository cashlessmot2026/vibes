import { useCallback, useEffect, useMemo, useState } from 'react'
import { Car, FileText, LogOut, MapPin, Navigation, Phone, Route as RouteIcon, ShieldAlert, Utensils, MessageCircle, ExternalLink, Clock, AlertTriangle, Fuel } from 'lucide-react'
import { supabase, getClientSession, setClientSession } from '../lib/supabase'
import { asset } from '../config'
import { useI18n } from '../i18n'
import LangPicker from '../components/LangPicker'
import MapView from '../components/MapView'
import Survey from '../pages/Survey'
import { Elapsed, fmtTime } from '../lib/format'
import { mapEmbed, routeEmbed, docPreview, folderEmbed } from '../lib/embed'
import { C } from './texts'

const KINDS = { buggy: 'Buggy', mula: 'Mula / UTV', ponton: 'Pontoon', otro: '' }
const pick = (obj, key, en) => (en ? obj?.[key + '_en'] || obj?.[key] : obj?.[key])
const dirLink = (lat, lng) => `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
const placeLink = (p) => p.url || (p.lat != null ? dirLink(p.lat, p.lng) : '')

// ---------------------------------------------------------------------------
function Login({ onLogin, tx }) {
  const [doc, setDoc] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { data, error } = await supabase.rpc('client_login', { p_document: doc, p_pin: pin })
    setBusy(false)
    if (error) {
      const m = error.message || ''
      return setErr(m.includes('locked') ? tx.locked : m.includes('invalid_credentials') ? tx.badLogin : tx.connErr)
    }
    const s = data?.[0]
    if (!s?.token) return setErr(tx.badLogin)
    setClientSession(s)
    onLogin()
  }

  return (
    <div className="screen">
      <div className="cl-login">
        <div style={{ alignSelf: 'flex-end' }}><LangPicker variant="menu" /></div>
        <img src={asset('logo.png')} alt="San Andrés Vibes" style={{ width: 220, margin: '4px auto 0' }} />
        <h1>{tx.loginTitle}</h1>
        <p>{tx.loginText}</p>
        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="cd">{tx.document}</label>
            <input id="cd" className="input" required autoComplete="off" value={doc} onChange={(e) => setDoc(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="cp">PIN</label>
            <input id="cp" className="input" required inputMode="numeric" autoComplete="off" maxLength={8} value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} style={{ letterSpacing: 8, fontSize: 20, textAlign: 'center' }} />
          </div>
          {err && <p className="err" style={{ margin: '0 0 12px' }}>{err}</p>}
          <button className="btn btn-primary btn-block" disabled={busy}>{busy ? '…' : tx.enter}</button>
        </form>
        <p className="hint" style={{ textAlign: 'center', marginTop: 14 }}>{tx.loginHelp}</p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// GPS opcional: solo se activa si el cliente acepta, y solo mientras la app está abierta
function useTracking(enabled) {
  useEffect(() => {
    if (!enabled || !navigator.geolocation) return
    let last = 0
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now()
        if (now - last < 20000) return
        last = now
        supabase.rpc('client_log_position', { p_lat: pos.coords.latitude, p_lng: pos.coords.longitude, p_acc: pos.coords.accuracy })
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 }
    )
    return () => navigator.geolocation.clearWatch(id)
  }, [enabled])
}

function GpsConsent({ tx, onAccept, onSkip, busy, err }) {
  return (
    <div className="modal-back" style={{ placeItems: 'center' }}>
      <div className="modal" style={{ textAlign: 'center' }}>
        <div className="check" style={{ margin: '0 auto 12px', width: 64, height: 64 }}><MapPin size={30} /></div>
        <h2>{tx.gpsTitle}</h2>
        <p style={{ color: 'var(--muted)', lineHeight: 1.5 }}>{tx.gpsWhy}</p>
        <p className="hint">{tx.gpsOptional}</p>
        {err && <p className="err">{err}</p>}
        <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
          <button className="btn btn-primary btn-block" disabled={busy} onClick={onAccept}>{busy ? '…' : tx.gpsOn}</button>
          <button className="btn btn-ghost btn-block" onClick={onSkip}>{tx.gpsSkip}</button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
function Home({ me, content, tx, en, onGps, gpsErr }) {
  const due = me.due_at ? new Date(me.due_at) : null
  const overdue = due && due < new Date()
  const pp = content?.settings?.pickup_point || {}
  const ppHas = pp.lat != null && pp.lng != null && pp.lat !== ''
  const ret = content?.settings?.return_info
  const rules = content?.settings?.parking_rules

  return (
    <div className="cl-stack">
      <div className="cl-hero">
        <div className="cl-hero-top">
          <Car size={20} /> {me.vehicle.name} <span className="tag" style={{ background: 'rgba(255,255,255,.2)', color: '#fff' }}>{me.vehicle.plate}</span>
        </div>
        <div className="cl-timer"><Elapsed start={me.started_at} /></div>
        <div className="cl-hero-sub"><Clock size={14} /> {tx.timeUsed}{due && <> · {tx.returnAt} <b>{fmtTime(due)}</b></>}</div>
        {overdue && <div className="cl-warn"><AlertTriangle size={14} /> {tx.overdue}</div>}
      </div>

      <div className="card">
        <h3><MapPin size={17} /> GPS</h3>
        {me.gps_consent ? (
          <>
            <p className="cl-p"><span className="pill ok">{tx.gpsActive}</span> {tx.gpsKeepOpen}</p>
            <button className="btn btn-ghost btn-sm" onClick={() => onGps(false)}>{tx.gpsOff}</button>
          </>
        ) : (
          <>
            <p className="cl-p">{tx.gpsWhy}</p>
            <button className="btn btn-primary btn-sm" onClick={() => onGps(true)}>{tx.gpsOn}</button>
            {gpsErr && <p className="err" style={{ marginTop: 8 }}>{gpsErr}</p>}
          </>
        )}
      </div>

      <div className="card">
        <h3><Navigation size={17} /> {tx.pickup}</h3>
        <p className="cl-p"><b>{pick(pp, 'name', en) || tx.pickupDefault}</b></p>
        {pick(pp, 'note', en) && <p className="cl-p">{pick(pp, 'note', en)}</p>}
        {ppHas && <Frame src={mapEmbed({ lat: pp.lat, lng: pp.lng })} title={tx.pickup} height={220} />}
        {(ppHas || pp.url) && (
          <a className="btn btn-primary btn-sm" style={{ marginTop: 10 }} href={pp.url || dirLink(pp.lat, pp.lng)} target="_blank" rel="noreferrer">
            <Navigation size={15} /> {tx.directions}
          </a>
        )}
        {!ppHas && !pp.url && <p className="hint">{tx.pickupMissing}</p>}
      </div>

      {(ret || rules) && (
        <div className="card">
          <h3><Fuel size={17} /> {tx.returnTitle}</h3>
          {ret && <p className="cl-p" style={{ whiteSpace: 'pre-wrap' }}>{en ? ret.en || ret.es : ret.es}</p>}
          {rules && <p className="cl-p" style={{ whiteSpace: 'pre-wrap' }}><b>🛑 </b>{en ? rules.en || rules.es : rules.es}</p>}
        </div>
      )}
    </div>
  )
}

// Marco (iframe) con vista previa incrustada
function Frame({ src, title, height = 260 }) {
  return <iframe className="cl-frame" style={{ height }} src={src} title={title} loading="lazy"
    referrerPolicy="no-referrer-when-downgrade" allow="fullscreen" />
}

// Botón que despliega/oculta el mapa del enlace en un marco
function MapToggle({ src, tx, title, open: initial = false }) {
  const [open, setOpen] = useState(initial)
  if (!src) return null
  return (
    <>
      <button className="btn btn-ghost btn-sm" onClick={() => setOpen((o) => !o)}>
        <MapPin size={15} /> {open ? tx.hidePreview : tx.preview}
      </button>
      {open && <div style={{ flexBasis: '100%' }}><Frame src={src} title={title} /></div>}
    </>
  )
}

function DocCard({ d, tx }) {
  const pv = docPreview(d.url)
  return (
    <div className="card">
      <div className="cl-doc-head">
        <FileText size={20} color="var(--blue)" /> <b>{d.title}</b>
        <a className="btn btn-ghost btn-sm" href={d.url} target="_blank" rel="noreferrer"><ExternalLink size={15} /> {tx.openFile}</a>
      </div>
      {pv?.type === 'image' && (
        <a href={d.url} target="_blank" rel="noreferrer"><img className="cl-img" src={pv.src} alt={d.title} loading="lazy" /></a>
      )}
      {pv?.type === 'frame' && <Frame src={pv.src} title={d.title} height={340} />}
      {!pv && <p className="hint" style={{ marginTop: 8 }}>{tx.noPreview}</p>}
    </div>
  )
}

function Docs({ tx }) {
  const [docs, setDocs] = useState(null)
  const [folder, setFolder] = useState('')
  useEffect(() => {
    supabase.rpc('client_docs').then(({ data }) => setDocs(data || []))
    supabase.rpc('client_vehicle_folder').then(({ data }) => setFolder(data || ''))
  }, [])
  if (!docs) return <div className="center-msg"><div className="spinner" /></div>
  const fEmbed = folderEmbed(folder)
  return (
    <div className="cl-stack">
      <p className="cl-p" style={{ margin: 0 }}>{tx.docsText}</p>
      {docs.map((d) => <DocCard key={d.id} d={d} tx={tx} />)}
      {folder && (
        <div className="card">
          <div className="cl-doc-head">
            <FileText size={20} color="var(--teal)" /> <b>{tx.docsFolder}</b>
            <a className="btn btn-ghost btn-sm" href={folder} target="_blank" rel="noreferrer"><ExternalLink size={15} /> {tx.openFile}</a>
          </div>
          {fEmbed && <Frame src={fEmbed} title={tx.docsFolder} height={360} />}
        </div>
      )}
      {!docs.length && !folder && <div className="empty">{tx.docsEmpty}</div>}
    </div>
  )
}

const GROUPS = [
  { id: 'all', cats: null },
  { id: 'eat', cats: ['restaurant', 'food'] },
  { id: 'beach', cats: ['beach'] },
  { id: 'bar', cats: ['bar'] },
  { id: 'gas', cats: ['gas'] },
  { id: 'parking', cats: ['parking'] }
]

function Places({ content, tx, en }) {
  const [g, setG] = useState('all')
  const list = useMemo(() => {
    const cats = GROUPS.find((x) => x.id === g).cats
    return (content?.places || []).filter((p) => !cats || cats.includes(p.category))
  }, [content, g])
  return (
    <div className="cl-stack">
      <div className="cl-chips">
        {GROUPS.map((x) => (
          <button key={x.id} className={g === x.id ? 'on' : ''} onClick={() => setG(x.id)}>{tx.groups[x.id]}</button>
        ))}
      </div>
      {list.map((p) => {
        const link = placeLink(p)
        return (
          <div className="card" key={p.id}>
            <div style={{ fontWeight: 700 }}>{pick(p, 'name', en)}</div>
            {pick(p, 'notes', en) && <p className="cl-p" style={{ margin: '4px 0 0' }}>{pick(p, 'notes', en)}</p>}
            <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              <MapToggle tx={tx} title={pick(p, 'name', en)} src={mapEmbed({ url: p.url, lat: p.lat, lng: p.lng, name: pick(p, 'name', en) })} />
              {link && <a className="btn btn-primary btn-sm" href={link} target="_blank" rel="noreferrer"><ExternalLink size={15} /> {tx.openMaps}</a>}
              {p.phone && <a className="btn btn-ghost btn-sm" href={`tel:${p.phone}`}><Phone size={15} /> {tx.call}</a>}
            </div>
          </div>
        )
      })}
      {!list.length && <div className="empty">{tx.noPlaces}</div>}
    </div>
  )
}

function Routes({ content, tx, en }) {
  const routes = content?.routes || []
  return (
    <div className="cl-stack">
      {routes.map((r) => {
        const pts = Array.isArray(r.points) ? r.points : []
        const embed = routeEmbed(pts, r.maps_url, pick(r, 'name', en))
        return (
          <div className="card" key={r.id}>
            <h3><RouteIcon size={17} /> {pick(r, 'name', en)}</h3>
            {pick(r, 'description', en) && <p className="cl-p">{pick(r, 'description', en)}</p>}
            {embed && <Frame src={embed} title={pick(r, 'name', en)} height={300} />}
            {pts.length > 0 && (
              <MapView height={240}
                markers={pts.map((p, i) => ({ lat: p.lat, lng: p.lng, label: String(i + 1), color: '#0a62ae' }))}
                track={pts.map((p) => [p.lat, p.lng])} />
            )}
            {pts.length > 0 && (
              <ol className="cl-pts">{pts.map((p, i) => <li key={i}>{p.name}</li>)}</ol>
            )}
            {r.maps_url && (
              <>
                <a className="btn btn-primary btn-sm" style={{ marginTop: 10 }} href={r.maps_url} target="_blank" rel="noreferrer">
                  <Navigation size={15} /> {tx.openRoute}
                </a>
                <p className="hint" style={{ marginTop: 8 }}>{tx.routeNote}</p>
              </>
            )}
          </div>
        )
      })}
      {!routes.length && <div className="empty">{tx.noRoutes}</div>}
    </div>
  )
}

function Sos({ content, me, tx, en }) {
  const m = content?.settings?.mechanic || {}
  const phone = m.phone || ''
  const digits = phone.replace(/\D/g, '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const shareLocation = () => {
    if (!navigator.geolocation) return setErr(tx.noGeo)
    setBusy(true); setErr('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBusy(false)
        const link = `https://www.google.com/maps?q=${pos.coords.latitude},${pos.coords.longitude}`
        const text = `${tx.sosMsg} ${me.vehicle.name} (${me.vehicle.plate}) — ${me.client_name}. ${link}`
        window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank')
      },
      () => { setBusy(false); setErr(tx.noGeo) },
      { enableHighAccuracy: true, timeout: 20000 }
    )
  }

  return (
    <div className="cl-stack">
      <div className="cl-sos">
        <ShieldAlert size={34} />
        <h2>{tx.sosTitle}</h2>
        <p>{en ? m.en || m.es : m.es}</p>
        {phone && <a className="btn btn-white btn-block" href={`tel:${phone}`}><Phone size={18} /> {tx.callMechanic} {phone}</a>}
        {digits && (
          <button className="btn btn-outline btn-block" disabled={busy} onClick={shareLocation} style={{ marginTop: 10 }}>
            <MessageCircle size={18} /> {busy ? '…' : tx.shareLoc}
          </button>
        )}
        {err && <p style={{ margin: '8px 0 0', fontSize: 13 }}>{err}</p>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
const TAB_ICONS = { home: Car, docs: FileText, places: Utensils, route: RouteIcon, sos: ShieldAlert }

function Main({ me, content, tx, en, reloadMe, onLogout }) {
  const [tab, setTab] = useState('home')
  const [ask, setAsk] = useState(() => {
    try { return !me.gps_consent && !localStorage.getItem('sav-gps-asked') } catch { return !me.gps_consent }
  })
  const [busy, setBusy] = useState(false)
  const [gpsErr, setGpsErr] = useState('')
  useTracking(me.gps_consent)

  const setGps = useCallback(async (on) => {
    setBusy(true); setGpsErr('')
    try {
      if (on) {
        // Pide el permiso del navegador antes de marcar el consentimiento
        await new Promise((res, rej) => {
          if (!navigator.geolocation) return rej(new Error('nogeo'))
          navigator.geolocation.getCurrentPosition(res, rej, { enableHighAccuracy: true, timeout: 20000 })
        })
      }
      await supabase.rpc('client_set_gps', { p_consent: on })
      await reloadMe()
      setAsk(false)
    } catch {
      setGpsErr(tx.gpsDenied)
    }
    setBusy(false)
  }, [reloadMe, tx])

  const skip = () => {
    try { localStorage.setItem('sav-gps-asked', '1') } catch { /* noop */ }
    setAsk(false)
  }

  const view = {
    home: <Home me={me} content={content} tx={tx} en={en} onGps={setGps} gpsErr={gpsErr} />,
    docs: <Docs tx={tx} />,
    places: <Places content={content} tx={tx} en={en} />,
    route: <Routes content={content} tx={tx} en={en} />,
    sos: <Sos content={content} me={me} tx={tx} en={en} />
  }[tab]

  return (
    <div className="screen">
      <header className="s-header">
        <img src={asset('logo.png')} alt="San Andrés Vibes" />
        <div className="s-header-actions">
          <LangPicker variant="menu" />
          <button className="icon-btn" onClick={onLogout} aria-label={tx.logout}><LogOut size={19} /></button>
        </div>
      </header>
      <main className="cl-body">
        <p className="cl-hello">{tx.hello}, <b>{me.client_name.split(' ')[0]}</b> 👋</p>
        {view}
      </main>
      <nav className="cl-nav">
        {Object.keys(TAB_ICONS).map((id) => {
          const Icon = TAB_ICONS[id]
          return (
            <button key={id} className={(tab === id ? 'on' : '') + (id === 'sos' ? ' sos' : '')} onClick={() => { setTab(id); window.scrollTo(0, 0) }}>
              <Icon size={21} /> {tx.tabs[id]}
            </button>
          )
        })}
      </nav>
      {ask && <GpsConsent tx={tx} busy={busy} err={gpsErr} onAccept={() => setGps(true)} onSkip={skip} />}
    </div>
  )
}

// ---------------------------------------------------------------------------
export default function ClientApp() {
  const { lang } = useI18n()
  const en = lang !== 'es'
  const tx = C[en ? 'en' : 'es']
  const [authed, setAuthed] = useState(() => !!getClientSession())
  const [me, setMe] = useState(null)
  const [content, setContent] = useState(null)
  const [loading, setLoading] = useState(!!getClientSession())

  useEffect(() => { document.title = 'San Andrés Vibes · Mi recorrido' }, [])

  const logout = useCallback(async () => {
    try { await supabase.rpc('client_logout') } catch { /* noop */ }
    setClientSession(null); setMe(null); setContent(null); setAuthed(false); setLoading(false)
  }, [])

  const reloadMe = useCallback(async () => {
    const { data, error } = await supabase.rpc('client_me')
    if (error) return
    if (!data || data.closed) { setClientSession(null); setMe(null); setAuthed(false); setLoading(false); return }
    setMe(data)
    setLoading(false)
  }, [])

  useEffect(() => {
    if (!authed) return
    setLoading(true)
    reloadMe()
    // Si el operario termina el alquiler, la app pasa sola a la encuesta
    const id = setInterval(reloadMe, 20000)
    return () => clearInterval(id)
  }, [authed, reloadMe])

  const active = me?.status === 'active'
  useEffect(() => {
    if (!active) return
    supabase.rpc('client_content').then(({ data }) => setContent(data))
  }, [active])

  if (!authed) return <Login tx={tx} onLogin={() => setAuthed(true)} />
  if (loading || !me) return <div className="screen"><div className="center-msg"><div><div className="spinner" />…</div></div></div>
  if (me.status === 'ended') {
    return (
      <>
        <div className="notice" style={{ margin: 0, textAlign: 'center', borderRadius: 0 }}>{tx.ended}</div>
        <Survey rentalMode />
      </>
    )
  }
  return <Main me={me} content={content} tx={tx} en={en} reloadMe={reloadMe} onLogout={logout} />
}
