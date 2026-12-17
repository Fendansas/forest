import { useEffect, useRef, useState } from 'react'

export function PhotoImage({
  blob,
  alt,
  onClick,
  cacheKey,
}: {
  blob: Blob
  alt?: string
  onClick?: () => void
  /**
   * Стабильный ключ записи (например, id фото). Пока ключ не изменился,
   * ссылка на Blob не пересоздаётся, даже если IndexedDB вернула новый
   * объект Blob после обновления списка.
   */
  cacheKey?: string | number
}) {
  const [url, setUrl] = useState('')
  const [retry, setRetry] = useState(0)
  const blobRef = useRef(blob)
  const identity = cacheKey ?? blob
  const retriedForRef = useRef<unknown>(null)

  useEffect(() => {
    blobRef.current = blob
  }, [blob])

  useEffect(() => {
    const next = URL.createObjectURL(blobRef.current)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [identity, retry])

  if (!url) return null
  return (
    <img
      src={url}
      alt={alt ?? 'Фото'}
      onClick={onClick}
      onError={() => {
        // На телефоне декодирование может сбоить при нехватке памяти.
        // Пробуем один раз пересоздать ссылку, но не зацикливаемся.
        if (retriedForRef.current === identity) return
        retriedForRef.current = identity
        setUrl('')
        setRetry((value) => value + 1)
      }}
    />
  )
}
