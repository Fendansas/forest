import { useState } from 'react'
import { IconBack } from '../components/Icons'

export default function Lock({ pin, onUnlock }: { pin: string; onUnlock: () => void }) {
  const [entered, setEntered] = useState('')
  const [error, setError] = useState(false)

  function press(digit: string) {
    if (entered.length >= 4) return
    const next = entered + digit
    setEntered(next)
    setError(false)
    if (next.length === 4) {
      if (next === pin) {
        setTimeout(onUnlock, 120)
      } else {
        setTimeout(() => {
          setEntered('')
          setError(true)
        }, 180)
      }
    }
  }

  function backspace() {
    setEntered((v) => v.slice(0, -1))
    setError(false)
  }

  return (
    <div className="lock-screen">
      <div className="lock-top">
        <div className="lock-mark">🌲</div>
        <h1>Лесной склад</h1>
        <p>Введите PIN-код</p>
      </div>

      <div className={`pin-dots${error ? ' shake' : ''}`}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={i < entered.length ? 'pin-dot filled' : 'pin-dot'} />
        ))}
      </div>
      {error ? <div className="lock-error">Неверный PIN-код</div> : <div className="lock-error-placeholder" />}

      <div className="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} type="button" className="key" onClick={() => press(d)}>
            {d}
          </button>
        ))}
        <div className="key-spacer" />
        <button type="button" className="key" onClick={() => press('0')}>
          0
        </button>
        <button type="button" className="key key-back" onClick={backspace} aria-label="Удалить цифру">
          <IconBack size={26} />
        </button>
      </div>

      <p className="lock-hint">Код хранится только на этом устройстве. Если забыли — данные можно восстановить из резервной копии.</p>
    </div>
  )
}
