// URLs "embebibles" (para <iframe>) a partir de enlaces de Google Maps / Drive / archivos.
// Los enlaces cortos (maps.app.goo.gl) NO se pueden incrustar: Google bloquea el marco.
// En ese caso se busca el lugar por nombre, que sí se puede previsualizar.

const enc = encodeURIComponent
const SAI = 'San Andrés isla Colombia'

export function mapEmbed({ url, lat, lng, name }) {
  if (lat != null && lat !== '' && lng != null && lng !== '') {
    return `https://maps.google.com/maps?q=${lat},${lng}&z=16&output=embed`
  }
  const u = (url || '').trim()
  try {
    const x = new URL(u)
    const host = x.hostname
    // Mi Mapa (mapas personalizados con rutas/capas)
    const mid = x.searchParams.get('mid')
    if (host.includes('google.') && x.pathname.startsWith('/maps/d/') && mid) return `https://www.google.com/maps/d/embed?mid=${enc(mid)}`
    if (host.includes('google.') && x.pathname.startsWith('/maps/embed')) return u
    // /maps/place/Nombre/@lat,lng,zoom
    const at = x.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/)
    if (host.includes('google.') && at) return `https://maps.google.com/maps?q=${at[1]},${at[2]}&z=16&output=embed`
    const place = x.pathname.match(/\/maps\/place\/([^/]+)/)
    if (host.includes('google.') && place) return `https://maps.google.com/maps?q=${enc(decodeURIComponent(place[1].replace(/\+/g, ' ')))}&output=embed`
    const q = x.searchParams.get('q') || x.searchParams.get('query')
    if (host.includes('google.') && q) return `https://maps.google.com/maps?q=${enc(q)}&output=embed`
  } catch { /* url vacía o inválida */ }
  return name ? `https://maps.google.com/maps?q=${enc(`${name} ${SAI}`)}&output=embed` : ''
}

// Ruta con 2+ puntos GPS: indicaciones de A a B pasando por los puntos intermedios
export function routeEmbed(points, url, name) {
  const pts = (points || []).filter((p) => p.lat != null && p.lng != null)
  if (pts.length >= 2) {
    const first = `${pts[0].lat},${pts[0].lng}`
    const rest = pts.slice(1).map((p) => `${p.lat},${p.lng}`).join('+to:')
    return `https://maps.google.com/maps?saddr=${first}&daddr=${rest}&output=embed`
  }
  return mapEmbed({ url, lat: pts[0]?.lat, lng: pts[0]?.lng, name })
}

export const isImage = (s) => /\.(jpe?g|png|gif|webp|avif|bmp)(\?|#|$)/i.test(s || '')
export const isPdf = (s) => /\.pdf(\?|#|$)/i.test(s || '')

// Vista previa de un documento: imagen directa, PDF, o archivo/carpeta de Drive
export function docPreview(url) {
  const u = (url || '').trim()
  if (!u) return null
  if (isImage(u)) return { type: 'image', src: u }
  const file = u.match(/drive\.google\.com\/file\/d\/([^/?#]+)/) || u.match(/drive\.google\.com\/open\?id=([^&#]+)/)
  if (file) return { type: 'frame', src: `https://drive.google.com/file/d/${file[1]}/preview` }
  const doc = u.match(/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([^/?#]+)/)
  if (doc) return { type: 'frame', src: `https://docs.google.com/${doc[1]}/d/${doc[2]}/preview` }
  if (isPdf(u)) return { type: 'frame', src: u }
  return null
}

export function folderEmbed(url) {
  const m = (url || '').match(/drive\.google\.com\/drive\/(?:u\/\d+\/)?folders\/([^/?#]+)/)
  return m ? `https://drive.google.com/embeddedfolderview?id=${m[1]}#grid` : ''
}
