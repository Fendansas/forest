import { useEffect, useState } from 'react'

export function PhotoImage({
  blob,
  alt,
  onClick,
}: {
  blob: Blob
  alt?: string
  onClick?: () => void
}) {
  const [url, setUrl] = useState('')

  useEffect(() => {
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])

  if (!url) return null
  return <img src={url} alt={alt ?? 'Фото'} onClick={onClick} />
}
