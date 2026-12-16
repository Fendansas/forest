import { useMemo, useState } from 'react'
import { IconBack } from '../components/Icons'
import { Button, Card, Empty, LinkButton, PageHead } from '../components/ui'
import {
  NORM_CATEGORIES,
  NORMS,
  NORMS_CHECKED_AT,
  normCategoryTitle,
  type NormCategoryId,
} from '../norms'

function normalize(value: string): string {
  return value.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim()
}

export default function NormsPage() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<NormCategoryId | 'all'>('all')

  const filtered = useMemo(() => {
    const normalizedQuery = normalize(query)
    const terms = normalizedQuery ? normalizedQuery.split(' ') : []
    return NORMS.filter((entry) => {
      if (category !== 'all' && entry.category !== category) return false
      if (terms.length === 0) return true
      const haystack = normalize(
        [
          entry.title,
          entry.document,
          entry.status,
          normCategoryTitle(entry.category),
          ...entry.summary,
          ...entry.tags,
        ].join(' '),
      )
      return terms.every((term) => haystack.includes(term))
    })
  }, [category, query])

  const hasFilters = query.trim() !== '' || category !== 'all'

  function resetFilters() {
    setQuery('')
    setCategory('all')
  }

  return (
    <div className="page norms-page">
      <PageHead
        title="Нормы и законодательство"
        subtitle={`Справочник мастера леса · проверено ${NORMS_CHECKED_AT}`}
        back={
          <LinkButton to="/settings" variant="ghost" small className="back-btn" aria-label="Назад в настройки">
            <IconBack size={22} />
          </LinkButton>
        }
      />

      <Card className="norms-disclaimer">
        <div className="norms-disclaimer-title">Справочная информация</div>
        <p>
          Здесь собраны краткие выжимки из нормативных документов, а не их полные тексты. Материалы не являются
          официальным изданием.
        </p>
        <p>
          Перед применением сверяйтесь с действующей редакцией документа на официальном источнике. Реквизиты и
          ссылки проверены {NORMS_CHECKED_AT}.
        </p>
      </Card>

      <Card className="norms-controls">
        <label className="field">
          <span className="field-label">Поиск по документам</span>
          <div className="norms-search-row">
            <input
              className="input"
              type="search"
              value={query}
              placeholder="Например: рубки, ГОСТ, штраф"
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
              enterKeyHint="search"
            />
            {query ? (
              <Button variant="ghost" small onClick={() => setQuery('')}>
                Очистить
              </Button>
            ) : null}
          </div>
        </label>

        <div className="field">
          <span className="field-label">Категории</span>
          <div className="chips norms-chips" role="group" aria-label="Категории документов">
            <button
              type="button"
              className={`chip norms-chip${category === 'all' ? ' active' : ''}`}
              aria-pressed={category === 'all'}
              onClick={() => setCategory('all')}
            >
              Все <span className="norms-chip-count">{NORMS.length}</span>
            </button>
            {NORM_CATEGORIES.map((item) => {
              const count = NORMS.filter((entry) => entry.category === item.id).length
              const active = category === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`chip norms-chip${active ? ' active' : ''}`}
                  aria-pressed={active}
                  onClick={() => setCategory(item.id)}
                >
                  {item.title} <span className="norms-chip-count">{count}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="norms-result-row">
          <span className="muted">
            Найдено: <strong>{filtered.length}</strong> из {NORMS.length}
          </span>
          {hasFilters ? (
            <button type="button" className="norms-reset" onClick={resetFilters}>
              Сбросить фильтры
            </button>
          ) : null}
        </div>
      </Card>

      <div className="norms-offline-note">
        База хранится в приложении и доступна без интернета. Ссылки на источники откроются, когда появится сеть.
      </div>

      {filtered.length === 0 ? (
        <Card>
          <Empty
            icon="📚"
            title="Ничего не найдено"
            text="Попробуйте изменить запрос или выбрать другую категорию."
            action={<Button onClick={resetFilters}>Сбросить поиск</Button>}
          />
        </Card>
      ) : (
        <div className="norms-list">
          {filtered.map((entry) => (
            <Card key={entry.id} className="norm-card">
              <div className="norm-card-top">
                <span className="norm-category">{normCategoryTitle(entry.category)}</span>
                <span className="norm-checked">Проверено: {NORMS_CHECKED_AT}</span>
              </div>

              <h2 className="norm-title">{entry.title}</h2>
              <div className="norm-doc">{entry.document}</div>
              <div className="norm-status">
                <span className="norm-status-label">Статус:</span> {entry.status}
              </div>

              <ul className="norm-summary">
                {entry.summary.map((point, index) => (
                  <li key={index}>{point}</li>
                ))}
              </ul>

              <div className="norm-tags">
                {entry.tags.map((tag) => (
                  <span key={tag} className="norm-tag">
                    #{tag}
                  </span>
                ))}
              </div>

              <div className="norm-source">
                <div className="norm-source-label">{entry.source.label}</div>
                <div className="norm-source-meta">
                  {entry.source.kind === 'official' ? 'Официальный источник' : 'Проверенная публикация'}
                </div>
                <a
                  className="norm-source-link"
                  href={entry.source.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Открыть источник: ${entry.title} (откроется в новой вкладке)`}
                >
                  Открыть источник <span aria-hidden="true">↗</span>
                </a>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card className="norms-footer-note">
        Материалы носят справочный характер и не заменяют официальный текст нормативного правового акта. Для
        официального учёта используйте ЕГАИС и 1С.
      </Card>

      <div className="bottom-space" />
    </div>
  )
}
