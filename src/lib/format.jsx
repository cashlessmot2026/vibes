import { useEffect, useState } from 'react'

export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

const p2 = (n) => String(n).padStart(2, '0')

export function fmtDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds || 0))
  return `${p2(Math.floor(s / 3600))}:${p2(Math.floor((s % 3600) / 60))}:${p2(s % 60)}`
}

// Segundos transcurridos entre inicio y fin (o ahora)
export const elapsedSeconds = (start, end, now = Date.now()) =>
  ((end ? new Date(end).getTime() : now) - new Date(start).getTime()) / 1000

export function Elapsed({ start, end, className }) {
  const now = useNow()
  return <span className={className} style={{ fontVariantNumeric: 'tabular-nums' }}>{fmtDuration(elapsedSeconds(start, end, now))}</span>
}

export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('es-CO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
export const fmtTime = (d) =>
  d ? new Date(d).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : '—'

// Valor para <input type="datetime-local"> en hora local
export function toLocalInput(d) {
  const x = d ? new Date(d) : new Date()
  return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}T${p2(x.getHours())}:${p2(x.getMinutes())}`
}
// Hoy a las 18:00 (hora de devolución habitual); si ya pasó, mañana
export function defaultDue() {
  const x = new Date()
  x.setHours(18, 0, 0, 0)
  if (x.getTime() < Date.now()) x.setDate(x.getDate() + 1)
  return toLocalInput(x)
}

export const mapsLink = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`

// "hace 3 min", "hace 2 h", "hace 4 d"
export function fmtAgo(d, now = Date.now()) {
  if (!d) return '—'
  const s = Math.max(0, (now - new Date(d).getTime()) / 1000)
  if (s < 60) return 'hace un momento'
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`
  return `hace ${Math.floor(s / 86400)} d`
}
