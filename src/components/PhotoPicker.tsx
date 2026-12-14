import { useEffect, useRef, useState } from 'react'
import { IconCamera, IconTrash } from './Icons'
import { compressImage } from '../utils'

export function PhotoPicker({
  label,
  value,
  onChange,
}: {
  label: string
  value: Blob | null
  onChange: (blob: Blob | null) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!value) {
      setUrl('')
      return
    }
    const next = URL.createObjectURL(value)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [value])

  async function handleFile(file: File) {
    setBusy(true)
    try {
      const blob = await compressImage(file)
      onChange(blob)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Не удалось обработать фото')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="photo-picker">
      <div className="photo-picker-label">{label}</div>
      {value ? (
        <div className="photo-picker-preview">
          {url ? <img src={url} alt={label} /> : null}
          <div className="photo-picker-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              Переснять
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy}
              onClick={() => onChange(null)}
            >
              <IconTrash size={16} /> Удалить
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="photo-picker-empty"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          <IconCamera size={22} />
          <span>{busy ? 'Обработка…' : 'Добавить фото'}</span>
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void handleFile(file)
          e.target.value = ''
        }}
      />
    </div>
  )
}
