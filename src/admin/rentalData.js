import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

// vehicles!vehicle_id: indica qué relación usar (vehicles también guarda last_gps_rental)
const RENTAL_SELECT = '*, vehicles!vehicle_id(plate, name, kind)'

// Alquileres, vehículos y última posición GPS de cada alquiler activo. Se actualiza cada 15 s.
export function useRentalData(poll = 15000) {
  const [rentals, setRentals] = useState([])
  const [vehicles, setVehicles] = useState([])
  const [last, setLast] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const [r, v] = await Promise.all([
          supabase.from('rentals').select(RENTAL_SELECT).order('started_at', { ascending: false }).limit(400),
          supabase.from('vehicles').select('*').order('plate')
        ])
        if (r.error) throw r.error
        if (v.error) throw v.error
        const activeIds = r.data.filter((x) => x.status === 'active').map((x) => x.id)
        let lastMap = {}
        if (activeIds.length) {
          const g = await supabase.from('gps_points').select('rental_id, lat, lng, accuracy, recorded_at')
            .in('rental_id', activeIds).order('recorded_at', { ascending: false }).limit(600)
          if (g.error) throw g.error
          for (const p of g.data) if (!lastMap[p.rental_id]) lastMap[p.rental_id] = p
        }
        if (!alive) return
        setRentals(r.data); setVehicles(v.data); setLast(lastMap); setError('')
      } catch (e) {
        if (alive) setError(e.message || 'Error cargando datos')
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => { alive = false }
  }, [tick])

  useEffect(() => {
    const id = setInterval(reload, poll)
    return () => clearInterval(id)
  }, [reload, poll])

  return { rentals, vehicles, last, loading, error, reload }
}
