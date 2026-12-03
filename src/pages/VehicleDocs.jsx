import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { Car } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { asset } from '../config'
import { useI18n } from '../i18n'
import LangPicker from '../components/LangPicker'
import { DocCard, FolderCard } from '../components/DocPreview'
import { C } from '../client/texts'

const KINDS = { buggy: 'Buggy', mula: 'Mula / UTV', ponton: 'Pontoon', otro: '' }

// Página pública que abre el TAG NFC (o QR) pegado en cada vehículo: #/v/<token>
export default function VehicleDocs() {
  const { token } = useParams()
  const { lang } = useI18n()
  const tx = C[lang === 'es' ? 'es' : 'en']
  const [data, setData] = useState(undefined) // undefined = cargando · null = no existe
  const [error, setError] = useState(false)

  const load = useCallback(async () => {
    setError(false); setData(undefined)
    const { data: d, error: e } = await supabase.rpc('public_vehicle_docs', { p_token: token })
    if (e) { setError(true); setData(null); return }
    setData(d || null)
  }, [token])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    document.title = `${data ? data.plate + ' · ' : ''}${tx.vdTitle} · San Andrés Vibes`
  }, [data, tx])

  return (
    <div className="screen">
      <header className="s-header">
        <img src={asset('logo.png')} alt="San Andrés Vibes" />
        <div className="s-header-actions"><LangPicker variant="menu" /></div>
      </header>
      <main className="cl-body" style={{ paddingBottom: 'calc(28px + env(safe-area-inset-bottom))' }}>
        {data === undefined && <div className="center-msg"><div><div className="spinner" /></div></div>}
        {data === null && (
          <div className="center-msg">
            <div>
              <p>{error ? tx.vdError : tx.vdNotFound}</p>
              {error && <button className="btn btn-primary" onClick={load}>{tx.retry}</button>}
            </div>
          </div>
        )}
        {data && (
          <div className="cl-stack">
            <div className="cl-hero">
              <div className="cl-hero-top"><Car size={20} /> {tx.vdTitle}</div>
              <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: 2, margin: '6px 0 2px' }}>{data.plate}</div>
              <div className="cl-hero-sub">{data.name}{KINDS[data.kind] ? ` · ${KINDS[data.kind]}` : ''}</div>
            </div>
            <p className="cl-p" style={{ margin: 0 }}>{tx.vdText}</p>
            {(data.docs || []).map((d) => <DocCard key={d.id} d={d} tx={tx} />)}
            <FolderCard folder={data.folder} tx={tx} />
            {!data.docs?.length && !data.folder && <div className="empty">{tx.docsEmpty}</div>}
          </div>
        )}
      </main>
    </div>
  )
}
