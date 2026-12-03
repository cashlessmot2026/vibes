import { ExternalLink, FileText } from 'lucide-react'
import { docPreview, folderEmbed } from '../lib/embed'

// Marco (iframe) con vista previa incrustada
export function Frame({ src, title, height = 260 }) {
  return <iframe className="cl-frame" style={{ height }} src={src} title={title} loading="lazy"
    referrerPolicy="no-referrer-when-downgrade" allow="fullscreen" />
}

// Tarjeta de un documento con vista previa (imagen, PDF o Drive)
export function DocCard({ d, tx }) {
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

// Carpeta de Drive con todos los documentos
export function FolderCard({ folder, tx }) {
  if (!folder) return null
  const fEmbed = folderEmbed(folder)
  return (
    <div className="card">
      <div className="cl-doc-head">
        <FileText size={20} color="var(--teal)" /> <b>{tx.docsFolder}</b>
        <a className="btn btn-ghost btn-sm" href={folder} target="_blank" rel="noreferrer"><ExternalLink size={15} /> {tx.openFile}</a>
      </div>
      {fEmbed && <Frame src={fEmbed} title={tx.docsFolder} height={360} />}
    </div>
  )
}
