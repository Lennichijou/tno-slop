import { Plus, RotateCcw, X } from 'lucide-react'
import { fullChart, shareOrder, type Share } from './render'
import { ideologies } from './template'

const russianNames: Record<string, string> = {
  'Esoteric Nazism': 'Эзотерический нацизм',
  'National Socialism': 'Национал-социализм',
  Fascism: 'Фашизм',
  Ultranationalism: 'Ультранационализм',
  Despotism: 'Деспотизм',
  Paternalism: 'Патернализм',
  Conservatism: 'Консерватизм',
  'Liberal Conservatism': 'Либеральный консерватизм',
  Liberalism: 'Либерализм',
  Progressivism: 'Прогрессивизм',
  Socialism: 'Социализм',
  Communism: 'Коммунизм',
}

type Props = {
  shares: Share[]
  onChange: (shares: Share[], merge?: boolean) => void
  t: (en: string, ru: string) => string
}

export function PartyChart({ shares, onChange, t }: Props) {
  const used = shares.reduce((sum, share) => sum + share.units, 0)
  const remaining = fullChart - used

  function update(index: number, patch: Partial<Share>) {
    onChange(
      shares.map((share, i) => (i === index ? { ...share, ...patch } : share)),
      true,
    )
  }

  function add() {
    if (remaining <= 0) return
    const unused = ideologies.findIndex((_, index) => !shares.some((s) => s.ideology === index))
    const ideology = unused < 0 ? 0 : unused
    const { color } = ideologies[ideology]
    onChange([...shares, { ideology, color, units: Math.min(1000, remaining) }])
  }

  return (
    <div className="party-chart">
      <div className="caption">
        {t('Party influence', 'Влияние партий')}
        <output>{used / 100}% / 100%</output>
      </div>

      {shares.map((share, i) => {
        const max = remaining + share.units
        const preset = ideologies[shareOrder(share)]
        return (
          <div className="share" key={i}>
            <select
              aria-label={`${t('Party ideology', 'Идеология партии')} ${i + 1}`}
              value={shareOrder(share)}
              onChange={(e) => {
                const ideology = Number(e.target.value)
                update(i, { ideology, color: ideologies[ideology]?.color ?? share.color })
              }}
            >
              {ideologies.map(({ name }, index) => (
                <option key={name} value={index}>
                  {t(name, russianNames[name])}
                </option>
              ))}
              <option value={ideologies.length}>{t('Custom', 'Своя идеология')}</option>
            </select>
            {preset && preset.color !== share.color && (
              <button
                title={t('Restore PSD color', 'Вернуть цвет из PSD')}
                onClick={() => update(i, { color: preset.color })}
              >
                <RotateCcw />
              </button>
            )}
            <input
              type="color"
              aria-label={`${t('Color', 'Цвет')} ${i + 1}`}
              value={share.color}
              onChange={(e) => update(i, { color: e.target.value })}
            />
            <input
              type="number"
              aria-label={`${t('Influence', 'Влияние')} ${i + 1}`}
              value={share.units / 100}
              min={0}
              max={max / 100}
              step={0.01}
              onFocus={(e) => e.target.select()}
              onChange={(e) => {
                const units = Math.round(Number(e.target.value) * 100)
                update(i, { units: Math.max(0, Math.min(max, units)) })
              }}
            />
            <span>%</span>
            <button
              title={`${t('Remove party', 'Удалить партию')} ${i + 1}`}
              onClick={() => onChange(shares.filter((_, j) => j !== i))}
            >
              <X />
            </button>
          </div>
        )
      })}

      <div className="caption">
        <button disabled={remaining <= 0} onClick={add}>
          <Plus />
          {t('Add share', 'Добавить долю')}
        </button>
        <small>
          {t('Remaining', 'Остаток')}: {remaining / 100}%
        </small>
      </div>
    </div>
  )
}
