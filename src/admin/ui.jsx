import { X } from 'lucide-react'

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={wide ? { width: 'min(820px, 100%)' } : undefined} role="dialog" aria-modal="true">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, hint, children }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </div>
  )
}

const MESSAGES = {
  vehicle_busy: 'Ese vehículo ya está alquilado o en mantenimiento.',
  vehicle_not_found: 'El vehículo no existe o está inactivo.',
  document_in_use: 'Ese documento ya tiene un alquiler activo.',
  name_required: 'Escribe el nombre del cliente.',
  document_required: 'Escribe la cédula o pasaporte del cliente.',
  rental_not_active: 'Ese alquiler ya fue terminado.',
  username_taken: 'Ese usuario ya existe.',
  invalid_username: 'Usuario inválido (3-32 letras, números, punto, guion).',
  password_too_short: 'La contraseña debe tener al menos 4 caracteres.',
  cannot_delete_self: 'No puedes eliminar tu propio usuario.',
  forbidden: 'No tienes permiso para esto.',
  not_authenticated: 'Tu sesión expiró. Vuelve a ingresar.',
  duplicate: 'Ya existe un registro con esos datos.'
}

export function errMsg(e) {
  const m = e?.message || String(e || '')
  for (const k of Object.keys(MESSAGES)) if (m.includes(k)) return MESSAGES[k]
  if (/duplicate key/i.test(m)) return MESSAGES.duplicate
  if (/row-level security|violates/i.test(m)) return 'No tienes permiso para esto.'
  if (/fetch|network/i.test(m)) return 'Sin conexión con el servidor.'
  return m || 'Ocurrió un error'
}

export const KINDS = { buggy: 'Buggy', mula: 'Mula', ponton: 'Bote pontón', otro: 'Otro' }
export const STATUS_LABEL = { available: 'Disponible', rented: 'Alquilado', maintenance: 'Mantenimiento' }
export const STATUS_PILL = { available: 'ok', rented: 'bad', maintenance: 'off' }
