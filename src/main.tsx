import { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Undo2,
  Redo2,
  RotateCcw,
  Download,
  Image as Picture,
  Upload,
  Crop,
  ShieldCheck,
  Minus,
  Plus,
  Scan,
  Maximize,
  Minimize,
  Grid2x2,
  X,
} from 'lucide-react'

import '@fontsource/ibm-plex-sans/400.css'
import '@fontsource/ibm-plex-sans/500.css'
import '@fontsource/ibm-plex-sans/600.css'
import './style.css'

import { FocusText } from './FocusText'
import { PartyChart } from './PartyChart'
import { LayersPanel } from './LayersPanel'
import { base, frameAt, frames, newStacks, patchLayer, type Frame, type Stacks } from './layers'
import { initial, draw, width, load, icons, iconPath, type Project } from './render'
import { badgePath, factionFor, factions } from './factions'

const database = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open('tno-studio', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('draft')
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})

const readDraft = async () =>
  new Promise<Project>((resolve, reject) => {
    database
      .then((db) => {
        const req = db.transaction('draft').objectStore('draft').get('current')
        req.onsuccess = () =>
          resolve({
            ...initial,
            ...req.result,
            stacks: req.result?.stacks ?? newStacks(req.result?.scale),
            presetName:
              req.result?.presetName ?? factionFor(req.result?.factionId)?.name ?? initial.presetName,
            // '' is the stored form of "same as the example"; there is no remove-photo action yet.
            photo: req.result?.photo || initial.photo,
            factionId: req.result?.factionId ?? (req.result ? -1 : initial.factionId),
          })
        req.onerror = () => reject(req.error)
      })
      .catch(reject)
  })

type FileKey = Frame | 'custom' | 'focus' | 'emblem' | 'presetEmblem'
type UploadKey = FileKey | 'layer'

function readLanguage() {
  try {
    return localStorage.getItem('language') === 'ru' ? 'ru' : 'en'
  } catch {
    return 'en'
  }
}

function App({ start }: { start: Project }) {
  const [language, setLanguage] = useState<'en' | 'ru'>(readLanguage)
  const t = (en: string, ru: string) => (language === 'ru' ? ru : en)

  useEffect(() => {
    document.documentElement.lang = language
    try {
      localStorage.setItem('language', language)
    } catch {
      // Storage may be disabled; the language still applies to this session.
    }
  }, [language])

  const [history, setHistory] = useState({ items: [start], at: 0 })
  const { items, at } = history,
    p = items[at]
  const faction = factionFor(p.factionId)

  const [tab, setTab] = useState<'event' | 'country' | 'layers'>('event')
  const [selection, setSelection] = useState<{ frame: Frame; id: string }>({
    frame: 'photo',
    id: 'base',
  })
  const frame = p.country ? selection.frame : 'photo'
  const [preview, setPreview] = useState<Stacks | null>(null)
  // Always points at the newest state; async work (uploads, drags) reads it instead of a stale closure.
  const latest = useRef(p)
  latest.current = p
  const drag = useRef<{
    pointer: number
    key: Frame
    id: string
    move: (x: number, y: number) => Stacks
    result?: Stacks
  } | null>(null)
  const raf = useRef(0)
  const [grid, setGrid] = useState(false),
    [full, setFull] = useState(false)
  const [zoom, setZoom] = useState(100),
    [fit, setFit] = useState(1)
  const [message, setMessage] = useState(''),
    [saved, setSaved] = useState(true)
  const [busy, setBusy] = useState(false)

  const stage = useRef<HTMLDivElement>(null),
    view = useRef<HTMLCanvasElement>(null)
  const input = useRef<HTMLInputElement>(null),
    target = useRef<UploadKey>('photo')
  const last = useRef({ time: 0, key: '' })
  const w = width(p)

  function change(patch: Partial<Project>, merge = false) {
    const key = Object.keys(patch)[0],
      time = Date.now()
    const combine = merge && last.current.key === key && time - last.current.time < 600
    last.current = { time, key: merge ? key : '' }

    setHistory(({ items, at }) => {
      const list = items.slice(0, at + (combine && at > 0 ? 0 : 1)).slice(-49)
      list.push({ ...items[at], ...patch })
      return { items: list, at: list.length - 1 }
    })
  }

  function step(dir: number) {
    last.current.key = ''
    setHistory((h) => ({ ...h, at: Math.max(0, Math.min(h.items.length - 1, h.at + dir)) }))
  }

  function selectLayer(key: Frame, id = 'base') {
    if (key !== 'photo' && !p.country) change({ country: true })
    setSelection({ frame: key, id })
    setTab('layers')
  }

  function startDrag(e: React.PointerEvent<HTMLCanvasElement>) {
    if (e.button || drag.current) return
    const canvas = e.currentTarget
    const rect = canvas.getBoundingClientRect()
    const ratio = w / rect.width
    const { clientX, clientY, pointerId } = e
    const key = frameAt((clientX - rect.left) * ratio, (clientY - rect.top) * ratio, p.country)
    if (!key) return
    const list = p.stacks[key]
    const active =
      tab === 'layers' && frame === key
        ? list.find((l) => l.id === selection.id && l.visible)
        : undefined
    const item =
      active ??
      list
        .slice()
        .reverse()
        .find((l) => l.visible)
    if (!item) return
    selectLayer(key, item.id)
    canvas.setPointerCapture(pointerId)
    const { width, height } = frames[key]
    const limit = (value: number, max: number) => Math.max(-max, Math.min(max, Math.round(value)))
    const startX = item.dx,
      startY = item.dy
    drag.current = {
      pointer: pointerId,
      key,
      id: item.id,
      move: (x, y) =>
        patchLayer(latest.current.stacks, key, item.id, {
          dx: limit(startX + (x - clientX) * ratio, width),
          dy: limit(startY + (y - clientY) * ratio, height),
        }),
    }
  }

  function moveDrag(e: React.PointerEvent<HTMLCanvasElement>) {
    const current = drag.current
    if (!current || current.pointer !== e.pointerId) return
    current.result = current.move(e.clientX, e.clientY)
    // One redraw per frame; overlapping pointer moves only refresh the pending result.
    if (!raf.current)
      raf.current = requestAnimationFrame(() => {
        raf.current = 0
        if (drag.current?.result) setPreview(drag.current.result)
      })
  }

  function endDrag(e: React.PointerEvent<HTMLCanvasElement>) {
    const current = drag.current
    if (!current || current.pointer !== e.pointerId) return
    if (raf.current) {
      cancelAnimationFrame(raf.current)
      raf.current = 0
    }
    const gone = !latest.current.stacks[current.key].some((l) => l.id === current.id)
    // If the layer was undone away mid-drag, drop the drag instead of resurrecting it.
    if (current.result && e.type === 'pointerup' && !gone) change({ stacks: current.result })
    drag.current = null
    setPreview(null)
  }

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') setFull(false)
      if ((e.ctrlKey || e.metaKey) && ['KeyZ', 'KeyY'].includes(e.code)) {
        const el = e.target as HTMLElement
        // Let text fields keep their native undo.
        if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el.isContentEditable) return
        e.preventDefault()
        step(e.shiftKey || e.code === 'KeyY' ? 1 : -1)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  useEffect(() => {
    const observer = new ResizeObserver(([{ contentRect: r }]) =>
      setFit(Math.max(0.1, Math.min(1, (r.width - 36) / w, (r.height - 24) / 524))),
    )
    observer.observe(stage.current!)
    return () => observer.disconnect()
  }, [w])

  useEffect(() => {
    let cancelled = false
    draw(preview ? { ...p, stacks: preview } : p)
      .then((canvas) => {
        if (cancelled) return
        const el = view.current!
        el.width = w
        el.height = 524
        el.getContext('2d')!.drawImage(canvas, 0, 0)
      })
      .catch(() => setMessage(t('Could not render the template', 'Не удалось отрисовать шаблон')))
    return () => {
      cancelled = true
    }
  }, [p, w, preview])

  useEffect(() => {
    let cancelled = false
    database
      .then((db) => {
        if (cancelled) return
        const tx = db.transaction('draft', 'readwrite')
        tx.oncomplete = () => setSaved(true)
        tx.onabort = () => setSaved(false)
        tx.objectStore('draft').put({ ...p, photo: p.photo === initial.photo ? '' : p.photo }, 'current')
      })
      .catch(() => setSaved(false))
    return () => {
      cancelled = true
    }
  }, [p])

  useEffect(() => {
    if (message) {
      const id = setTimeout(() => setMessage(''), 4000)
      return () => clearTimeout(id)
    }
  }, [message])

  async function upload(file: File, key: UploadKey) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 25000000) {
      setMessage(t('Choose a PNG, JPEG or WebP up to 25 MB', 'Выберите PNG, JPEG или WebP до 25 МБ'))
      return
    }

    const url = URL.createObjectURL(file)
    try {
      const img = await load(url)
      const max = key === 'photo' || (key === 'layer' && frame === 'photo') ? 2400 : 800
      const ratio = Math.min(1, max / Math.max(img.width, img.height))
      const el = document.createElement('canvas')
      el.width = Math.max(1, img.width * ratio)
      el.height = Math.max(1, img.height * ratio)
      el.getContext('2d')!.drawImage(img, 0, 0, el.width, el.height)
      const data = el.toDataURL(key === 'photo' ? 'image/webp' : 'image/png', 0.95)
      if (key === 'layer') {
        const id = `layer-${crypto.getRandomValues(new Uint32Array(3)).join('-')}`
        const item = { ...base, id, name: file.name, src: data }
        // Build the patch from the newest stacks: state may have changed while the file decoded.
        const stacks = latest.current.stacks
        change({ stacks: { ...stacks, [frame]: [...stacks[frame], item] } })
        selectLayer(frame, item.id)
      } else if (key === 'photo' || key === 'flag' || key === 'portrait') {
        change({
          [key]: data,
          stacks: patchLayer(latest.current.stacks, key, 'base', base),
          ...(key === 'photo' ? { x: 50, y: 50 } : { country: true }),
        })
        setSelection({ frame: key, id: 'base' })
      } else change({ [key]: data, country: true })
    } catch {
      setMessage(t('Could not open the image', 'Не удалось открыть изображение'))
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  function pick(key: UploadKey) {
    target.current = key
    input.current!.click()
  }

  async function download() {
    setBusy(true)
    try {
      const el = await draw(p)
      const link = document.createElement('a')
      link.download = (p.title.replace(/[\\/:*?"<>|]/g, '').trim() || 'TNO') + '.png'
      link.href = el.toDataURL('image/png')
      link.click()
    } catch {
      setMessage(t('Could not save PNG', 'Не удалось сохранить PNG'))
    } finally {
      setBusy(false)
    }
  }

  function field(key: keyof Project, label: string, max = 48) {
    const props = {
      value: String(p[key]),
      maxLength: max,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (key === 'quote' && e.target.value.split('\n').length > 7) return
        change({ [key]: e.target.value }, true)
      },
    }
    return (
      <label className="field">
        {label}
        {key === 'quote' ? <textarea rows={3} {...props} /> : <input {...props} />}
      </label>
    )
  }

  function toggle(key: 'mono' | 'lines' | 'country', label: string) {
    return (
      <button
        className="toggle"
        role="switch"
        aria-checked={p[key]}
        onClick={() => change({ [key]: !p[key] })}
      >
        {label}
        <i />
      </button>
    )
  }

  function iconSize(key: 'emblemScale' | 'iconScale' | 'focusScale', label: string) {
    return (
      <div className="icon-size">
        <label htmlFor={key}>{label}</label>
        <button title={t('Reset to 100%', 'Вернуть 100%')} onClick={() => change({ [key]: 100 })}>
          {p[key]}% <RotateCcw />
        </button>
        <input
          id={key}
          type="range"
          min={25}
          max={150}
          step={1}
          value={p[key]}
          onChange={(e) => change({ [key]: +e.target.value }, true)}
        />
      </div>
    )
  }

  function file(key: FileKey, label: string) {
    return (
      <div className="file">
        {p[key] ? <img src={p[key]} alt="" /> : <Picture />}
        <button onClick={() => pick(key)}>
          {label}
          <Upload />
        </button>
        {(key === 'flag' || key === 'portrait') && (
          <button title={t('Edit layers', 'Редактировать слои')} onClick={() => selectLayer(key)}>
            <Crop />
          </button>
        )}
        {p[key] && (
          <button title={t('Remove image', 'Убрать изображение')} onClick={() => change({ [key]: '' })}>
            <X />
          </button>
        )}
      </div>
    )
  }

  return (
    <div className={'app' + (full ? ' full' : '')}>
      <header>
        <div className="brand">TNO Slop Editor</div>
        <select
          className="language"
          aria-label={t('Language', 'Язык')}
          value={language}
          onChange={(e) => setLanguage(e.target.value === 'ru' ? 'ru' : 'en')}
        >
          <option value="en">EN</option>
          <option value="ru">RU</option>
        </select>

        <div className="actions">
          <button
            disabled={!at}
            title={t('Undo (Ctrl+Z)', 'Отменить (Ctrl+Z)')}
            onClick={() => step(-1)}
          >
            <Undo2 />
          </button>
          <button
            disabled={at === items.length - 1}
            title={t('Redo (Ctrl+Y)', 'Повторить (Ctrl+Y)')}
            onClick={() => step(1)}
          >
            <Redo2 />
          </button>
          <b />
          <button
            title={t('Reset', 'Сбросить')}
            onClick={() => {
              if (confirm(t('Restore the example event?', 'Вернуть исходный пример?'))) {
                change(initial)
                setSelection({ frame: 'photo', id: 'base' })
                setTab('event')
                setZoom(100)
              }
            }}
          >
            <RotateCcw />
            <span>{t('Reset', 'Сбросить')}</span>
          </button>
          <button
            className="primary"
            aria-label={t('Export PNG', 'Экспорт PNG')}
            disabled={busy}
            onClick={download}
          >
            <Download />
            {t('Export PNG', 'Экспорт PNG')}
          </button>
        </div>
      </header>

      <aside>
        <nav>
          <button aria-pressed={tab === 'event'} onClick={() => setTab('event')}>
            {t('Event', 'Событие')}
          </button>
          <button aria-pressed={tab === 'country'} onClick={() => setTab('country')}>
            {t('Country', 'Страна')}
          </button>
          <button aria-pressed={tab === 'layers'} onClick={() => setTab('layers')}>
            {t('Layers', 'Слои')}
          </button>
        </nav>

        <div className="fields" key={String(tab)}>
          {tab === 'layers' ? (
            <LayersPanel
              project={preview ? { ...p, stacks: preview } : p}
              frame={frame}
              selected={selection.id}
              select={selectLayer}
              upload={pick}
              commit={(stacks, merge) => change({ stacks }, merge)}
              t={t}
            />
          ) : tab === 'event' ? (
            <>
              {field('title', t('Title', 'Заголовок'), 60)}

              <div className="caption">
                {t('Image', 'Изображение')}
                <small>573 × 455 px</small>
              </div>
              <div
                className="photo"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  if (e.dataTransfer.files[0]) upload(e.dataTransfer.files[0], 'photo')
                }}
              >
                <img
                  src={p.photo}
                  alt={t('Event image', 'Изображение события')}
                  style={{ filter: p.mono ? 'grayscale(1)' : '' }}
                />
                <button onClick={() => pick('photo')}>
                  <Upload />
                  {t('Replace', 'Заменить')}
                </button>
                <button
                  title={t('Edit layers', 'Редактировать слои')}
                  onClick={() => selectLayer('photo')}
                >
                  <Crop />
                </button>
              </div>

              {field('quote', t('Quote', 'Цитата'), 280)}
              {field('author', t('Author', 'Автор цитаты'))}
              {field('option', t('Button text', 'Текст кнопки'), 36)}

              <section>
                {toggle('mono', t('Black and white', 'Чёрно-белое фото'))}
                {toggle('lines', t('CRT effect', 'Эффект ЭЛТ'))}
              </section>
            </>
          ) : (
            <>
              {toggle('country', t('Show country panel', 'Показать карточку страны'))}
              {!p.country ? (
                <button className="enable" onClick={() => change({ country: true })}>
                  <Plus />
                  {t('Add country', 'Добавить страну')}
                </button>
              ) : (
                <>
                  {field('name', t('Country name', 'Название страны'), 160)}
                  {file('flag', t('Flag', 'Флаг страны'))}

                  <label className="field">
                    {t('Alliance', 'Альянс')}
                    <select
                      value={faction?.first ?? p.factionId}
                      onChange={(e) => {
                        const factionId = +e.target.value
                        const selected = factionFor(factionId)
                        change(
                          selected
                            ? { factionId, presetName: selected.name, presetEmblem: '' }
                            : { factionId },
                        )
                      }}
                    >
                      <option value={0}>{t('No alliance', 'Без альянса')}</option>
                      <option value={-1}>{t('Custom alliance', 'Свой альянс')}</option>
                      {factions.map((f) => (
                        <option key={f.first} value={f.first}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {p.factionId !== 0 &&
                    field(
                      faction ? 'presetName' : 'alliance',
                      t('Alliance name', 'Название альянса'),
                      160,
                    )}

                  {faction && (
                    <div className="file">
                      <img src={badgePath(p.factionId)} alt={t('Alliance emblem', 'Эмблема альянса')} />
                      <select
                        aria-label={t('Alliance status', 'Статус в альянсе')}
                        value={p.factionId}
                        disabled={faction.roles.length === 1}
                        onChange={(e) => change({ factionId: +e.target.value, presetEmblem: '' })}
                      >
                        {faction.roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r[language]}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {p.factionId === -1 && (
                    <div className="file">
                      {p.customBadge > 0 && <img src={badgePath(p.customBadge)} alt="" />}
                      <select
                        aria-label={t('Alliance emblem', 'Эмблема альянса')}
                        value={p.customBadge}
                        onChange={(e) => change({ customBadge: +e.target.value, emblem: '' })}
                      >
                        <option value={0}>{t('No preset emblem', 'Без встроенной эмблемы')}</option>
                        {factions.map((f) => (
                          <optgroup key={f.first} label={f.name}>
                            {f.roles.map((r) => (
                              <option key={r.id} value={r.id}>
                                {f.name} — {r[language]}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </div>
                  )}
                  {p.factionId !== 0 &&
                    file(
                      faction ? 'presetEmblem' : 'emblem',
                      t('Custom alliance emblem', 'Своя эмблема альянса'),
                    )}
                  {(faction || (p.factionId === -1 && Boolean(p.customBadge || p.emblem))) &&
                    iconSize('emblemScale', t('Emblem size', 'Размер эмблемы альянса'))}

                  {field('leader', t('Leader', 'Лидер'))}
                  {file('portrait', t('Leader portrait', 'Портрет лидера'))}
                  {field('party', t('Party', 'Партия'), 160)}

                  <PartyChart
                    shares={p.shares}
                    t={t}
                    onChange={(shares, merge) => change({ shares }, merge)}
                  />

                  {field('ideology', t('Ideology', 'Идеология'), 160)}

                  <div className="file">
                    <img src={iconPath(p.icon)} alt="" />
                    <select
                      aria-label={t('Ideology icon', 'Иконка идеологии')}
                      value={p.icon}
                      onChange={(e) => change({ icon: +e.target.value, custom: '' })}
                    >
                      {icons.map((name, i) => (
                        <option key={i} value={i}>
                          {name.replaceAll('_', ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                  {file('custom', t('Custom ideology icon', 'Своя иконка идеологии'))}
                  {iconSize('iconScale', t('Ideology icon size', 'Размер иконки идеологии'))}
                  {field('elections', t('Elections', 'Выборы'), 160)}

                  <FocusText project={p} change={change} t={t} />
                  {file('focus', t('Focus icon', 'Иконка нац. фокуса'))}
                  {iconSize('focusScale', t('Focus icon size', 'Размер иконки фокуса'))}
                </>
              )}
            </>
          )}
        </div>
        <footer>
          <ShieldCheck />
          {saved
            ? t('Saved in this browser', 'Всё хранится в браузере')
            : t('Autosave unavailable', 'Автосохранение недоступно')}
        </footer>
      </aside>

      <main className={grid ? 'grid' : ''}>
        <div className="tools">
          <small>{w} × 524 px</small>
          <button title={t('Grid', 'Сетка')} aria-pressed={grid} onClick={() => setGrid(!grid)}>
            <Grid2x2 />
          </button>
          <button
            title={full ? t('Collapse', 'Свернуть') : t('Expand', 'Развернуть')}
            onClick={() => setFull(!full)}
          >
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>

        <div className="stage" ref={stage}>
          <canvas
            ref={view}
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
            aria-label={t('Super event preview', 'Предпросмотр суперивента')}
            style={{ width: (w * fit * zoom) / 100, height: (524 * fit * zoom) / 100 }}
          />
        </div>

        <div className="zoom">
          <button
            title={t('Zoom out', 'Уменьшить')}
            disabled={zoom <= 25}
            onClick={() => setZoom(zoom - 25)}
          >
            <Minus />
          </button>
          <button title={t('Reset zoom', 'Исходный масштаб')} onClick={() => setZoom(100)}>
            {zoom}%
          </button>
          <button
            title={t('Zoom in', 'Увеличить')}
            disabled={zoom >= 300}
            onClick={() => setZoom(zoom + 25)}
          >
            <Plus />
          </button>
          <b />
          <button title={t('Fit to screen', 'Вписать в экран')} onClick={() => setZoom(100)}>
            <Scan />
          </button>
        </div>
      </main>

      <input
        hidden
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) upload(f, target.current)
          e.target.value = ''
        }}
      />
      {message && (
        <div className="toast" role="alert">
          {message}
        </div>
      )}
    </div>
  )
}

readDraft()
  .catch(() => initial)
  .then((start) => createRoot(document.getElementById('root')!).render(<App start={start} />))
