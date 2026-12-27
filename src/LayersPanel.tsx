import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, RotateCcw, Trash2, Upload } from 'lucide-react'
import { frames, frameKeys, patchLayer, placement, type Frame, type Stacks } from './layers'
import type { Project } from './render'

type Props = {
  project: Project
  frame: Frame
  selected: string
  select: (frame: Frame, id: string) => void
  upload: (key: Frame | 'layer') => void
  commit: (stacks: Stacks, merge?: boolean) => void
  t: (en: string, ru: string) => string
}

export function LayersPanel({ project, frame, selected, select, upload, commit, t }: Props) {
  const { stacks } = project
  const list = stacks[frame]
  const current = list.find((l) => l.id === selected) ?? list.find((l) => l.id === 'base')!
  const index = list.indexOf(current)
  const names = {
    photo: t('Event image', 'Фон события'),
    flag: t('Flag', 'Флаг'),
    portrait: t('Leader portrait', 'Портрет лидера'),
  }
  const { width, height } = frames[frame]

  function move(delta: number) {
    const ordered = list.slice()
    ordered.splice(index, 1)
    ordered.splice(index + delta, 0, current)
    commit({ ...stacks, [frame]: ordered })
  }

  function remove() {
    commit({ ...stacks, [frame]: list.filter((l) => l !== current) })
    select(frame, 'base')
  }

  function slider(key: keyof typeof placement, label: string, min: number, max: number) {
    return (
      <label className="range">
        {label}
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          value={current[key]}
          onChange={(e) =>
            commit(patchLayer(stacks, frame, current.id, { [key]: +e.target.value }), true)
          }
        />
        <output>
          {current[key]}
          {key === 'dx' || key === 'dy' ? ' px' : '%'}
        </output>
      </label>
    )
  }

  return (
    <div className="layers">
      <label className="field">
        {t('Image area', 'Область изображения')}
        <select value={frame} onChange={(e) => select(e.target.value as Frame, 'base')}>
          {frameKeys.map((k) => (
            <option value={k} key={k}>
              {names[k]}
            </option>
          ))}
        </select>
      </label>
      <button className="add-layer" onClick={() => upload('layer')}>
        <Plus />
        {t('Add image layer', 'Добавить слой')}
      </button>

      {list
        .slice()
        .reverse()
        .map((item) => {
          const src = item.src || project[frame]
          const name = item.name || names[frame]
          return (
            <div className="layer-row" key={item.id}>
              <button
                aria-pressed={current === item}
                onClick={() => select(frame, item.id)}
                title={name}
              >
                {src && <img src={src} alt="" />}
                <span>{name}</span>
              </button>
              <button
                title={item.visible ? t('Hide layer', 'Скрыть слой') : t('Show layer', 'Показать слой')}
                onClick={() => commit(patchLayer(stacks, frame, item.id, { visible: !item.visible }))}
              >
                {item.visible ? <Eye /> : <EyeOff />}
              </button>
            </div>
          )
        })}

      <div className="layer-tools">
        <button
          title={t('Move up', 'На слой выше')}
          disabled={index === list.length - 1}
          onClick={() => move(1)}
        >
          <ArrowUp />
        </button>
        <button title={t('Move down', 'На слой ниже')} disabled={!index} onClick={() => move(-1)}>
          <ArrowDown />
        </button>
        <button
          title={t('Reset adjustments', 'Сбросить настройки слоя')}
          onClick={() => commit(patchLayer(stacks, frame, current.id, placement))}
        >
          <RotateCcw />
        </button>
        {current.id === 'base' ? (
          <button title={t('Replace image', 'Заменить изображение')} onClick={() => upload(frame)}>
            <Upload />
          </button>
        ) : (
          <button title={t('Delete layer', 'Удалить слой')} onClick={remove}>
            <Trash2 />
          </button>
        )}
      </div>

      {slider('scale', t('Scale', 'Масштаб'), 5, 400)}
      {slider('dx', 'X', -width, width)}
      {slider('dy', 'Y', -height, height)}
      {slider('opacity', t('Opacity', 'Непрозрачность'), 0, 100)}
      <small>
        {t(
          'Drag inside the preview to move the selected layer.',
          'Перетащите выбранный слой на холсте, чтобы изменить его положение.',
        )}
      </small>
    </div>
  )
}
