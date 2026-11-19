import { supabase } from './supabase'

const BUCKET = 'sav-files'

// Reduce fotos grandes (cámara del teléfono) antes de subirlas
async function compressImage(file, max = 1600, quality = 0.82) {
  try {
    const bmp = await createImageBitmap(file)
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * k)
    canvas.height = Math.round(bmp.height * k)
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality))
    return blob || file
  } catch {
    return file
  }
}

export async function uploadFile(folder, file) {
  const isImg = file.type.startsWith('image/') && file.type !== 'image/gif'
  const blob = isImg ? await compressImage(file) : file
  const ext = isImg && blob !== file ? 'jpg' : (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin'
  const path = `${folder}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    contentType: blob.type || file.type || 'application/octet-stream',
    cacheControl: '31536000'
  })
  if (error) throw error
  return { path, url: supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl }
}

export async function removeFile(path) {
  if (path) await supabase.storage.from(BUCKET).remove([path])
}
