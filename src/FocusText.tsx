import { useRef } from 'react'
import { defaultColor, type Project } from './render'

type Props = {
  project: Project
  change: (patch: Partial<Project>, merge?: boolean) => void
  t: (en: string, ru: string) => string
}

const palette = [defaultColor, '#ffffff', '#f7cc58', '#ff6868', '#68e096', '#63cfff', '#c699ff']

export function FocusText({ project, change, t }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const { goal, goalColors } = project
  // Index colors by UTF-16 offset to match selectionStart and selectionEnd.
  const colors = Array.from({ length: goal.length }, (_, i) => goalColors[i] ?? defaultColor)

  function paint(color: string) {
    const field = input.current!
    const start = field.selectionStart ?? 0
    const end = field.selectionEnd ?? 0
    const next = colors.slice()
    if (start === end) next.fill(color)
    else next.fill(color, start, end)
    change({ goalColors: next })
  }

  function edit(value: string, cursor: number) {
    let start = 0
    while (start < cursor && start < goal.length && value[start] === goal[start]) start++
    let suffix = 0
    while (
      suffix < Math.min(value.length, goal.length) - start &&
      value.at(-1 - suffix) === goal.at(-1 - suffix)
    )
      suffix++
    const inserted = Array(value.length - start - suffix).fill(
      colors[start - 1] ?? colors[0] ?? defaultColor,
    )
    change(
      {
        goal: value,
        goalColors: [...colors.slice(0, start), ...inserted, ...colors.slice(goal.length - suffix)],
      },
      true,
    )
  }

  return (
    <div className="focus-text">
      <label className="field">
        {t('National focus', 'Национальный фокус')}
        <input
          ref={input}
          value={goal}
          maxLength={48}
          onChange={(e) => edit(e.target.value, e.target.selectionStart ?? 0)}
        />
      </label>
      <div className="palette">
        {palette.map((color) => (
          <button
            key={color}
            style={{ background: color }}
            title={color === defaultColor ? t('Default color', 'Исходный цвет') : color}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => paint(color)}
          />
        ))}
        <input
          type="color"
          aria-label={t('Custom color', 'Свой цвет')}
          defaultValue={defaultColor}
          onChange={(e) => paint(e.target.value)}
        />
      </div>
      <small>
        {t('Color the selected text or the whole line.', 'Цвет для выделенного текста или всей строки.')}
      </small>
    </div>
  )
}
