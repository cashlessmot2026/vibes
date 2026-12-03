// Grabar un link en un TAG NFC desde el navegador.
// Solo Chrome en Android tiene Web NFC; en iPhone y PC se explica cómo hacerlo con la app "NFC Tools".
// Un TAG grabado con un registro URL lo abren de forma nativa iPhone (XS o más nuevo) y Android.

export const canWriteNfc = () => typeof window !== 'undefined' && 'NDEFReader' in window

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export const noNfcHelp = () => isIOS()
  ? 'En iPhone el navegador no puede grabar TAG NFC. Copia el link e instala la app gratuita “NFC Tools”: Escribir → Agregar un registro → URL → pega el link → Escribir, y acerca el TAG a la parte superior del iPhone.'
  : 'Este navegador no puede grabar TAG NFC. Abre el panel en Chrome en un Android con NFC activado, o usa la app gratuita “NFC Tools” (Android o iPhone): Escribir → Agregar un registro → URL → pega el link.'

/**
 * Graba `url` en un TAG. setStatus recibe { kind: 'info'|'wait'|'ok'|'err', text }.
 * Devuelve true si se grabó.
 */
export async function writeNfcUrl(url, setStatus, okText = '¡TAG NFC grabado!') {
  if (!canWriteNfc()) {
    setStatus({ kind: 'info', text: noNfcHelp() })
    return false
  }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 30000)
  setStatus({ kind: 'wait', text: 'Acerca el TAG NFC a la parte trasera del teléfono…' })
  try {
    await new window.NDEFReader().write({ records: [{ recordType: 'url', data: url }] }, { signal: ctrl.signal, overwrite: true })
    setStatus({ kind: 'ok', text: okText })
    return true
  } catch (e) {
    setStatus({
      kind: 'err',
      text: e?.name === 'AbortError' ? 'Tiempo agotado. Inténtalo de nuevo.'
        : e?.name === 'NotAllowedError' ? 'Permite el uso de NFC en el navegador (y activa el NFC del teléfono).'
        : 'No se pudo grabar el TAG: ' + (e?.message || e)
    })
    return false
  } finally {
    clearTimeout(timer)
  }
}
