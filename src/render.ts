import { assets, icons, ideologies, templateImage } from './template'
import { badgePath, badgePosition, factionFor } from './factions'
import photo from '../assets/images/apollo.jpg'
import { frames, frameKeys, newStacks, type Frame } from './layers'

export const defaultColor = '#bad2cd'
// Integer hundredths of a percent keep the total exact.
export type Share = { color: string; units: number; ideology?: number }
export const fullChart = 10000
export const shareOrder = (share: Share) => share.ideology ?? ideologies.length

export const initial = {
  title: 'THE MOON LANDING',
  photo,
  stacks: newStacks(),
  x: 50,
  y: 0,
  mono: true,
  lines: true,
  quote: '“That’s one small step for man,\none giant leap for mankind.”',
  author: 'Neil Armstrong',
  option: 'A new era',
  country: false,
  name: 'United States of America',
  factionId: 294,
  presetName: factionFor(294)!.name,
  presetEmblem: '',
  customBadge: 0,
  alliance: '',
  emblem: '',
  emblemScale: 100,
  iconScale: 100,
  focusScale: 100,
  leader: 'Richard Nixon',
  party: 'Republican Party',
  shares: [] as Share[],
  ideology: 'Liberalism',
  elections: 'Elections: November 1972',
  goal: 'Apollo Program',
  goalColors: [] as string[],
  icon: 49,
  custom: '',
  focus: '',
  flag: '',
  portrait: '',
}


export type Project = typeof initial
export { icons }
export const width = (p: Project) => (p.country ? 1113 : 585)
const cache = new Map<string, Promise<HTMLImageElement>>()

export function load(src: string) {
  if (cache.has(src)) return cache.get(src)!
  const img = new Image()
  img.src = src
  const promise = img.decode().then(() => img)
  // One-shot blob URLs (uploads) are revoked right after; keeping them would pin bitmaps.
  if (src.startsWith('blob:')) return promise
  promise.catch(() => cache.delete(src))
  cache.set(src, promise)
  if (cache.size > 38) cache.delete(cache.keys().next().value!)
  return promise
}
export const iconPath = (i: number) => templateImage(`icon${i}`)
export function allianceInfo(p: Project) {
  if (!p.factionId) return { name: '', src: '', id: 0 }
  const custom = p.factionId === -1
  const upload = custom ? p.emblem : p.presetEmblem
  const id = upload ? 0 : custom ? p.customBadge : p.factionId
  return {
    name: custom ? p.alliance : p.presetName,
    src: upload || (id ? badgePath(id) : ''),
    id,
  }
}

const fontSpec = (size: number, aldrich = false) =>
  `400 ${size}px "${aldrich ? 'Aldrich Cyrillic' : 'Bombardier'}", sans-serif`

const fonts = [fontSpec(20, true), fontSpec(24)]

export async function draw(p: Project) {
  const canvas = document.createElement('canvas')
  canvas.width = width(p)
  canvas.height = 524
  const c = canvas.getContext('2d')!
  const images: Record<string, HTMLImageElement> = {}
  const alliance = allianceInfo(p)
  const sources: Record<string, string> = { photo: p.photo }
  for (const key of frameKeys) {
    if (key !== 'photo' && !p.country) continue
    for (const item of p.stacks[key]) {
      if (item.visible && item.src) sources[item.id] = item.src
    }
  }
  for (const id of Object.keys(assets)) if (p.country || +id < 58) sources[id] = templateImage(id)
  if (p.country)
    Object.assign(sources, {
      portrait: p.portrait,
      flag: p.flag,
      emblem: alliance.src,
      focus: p.focus,
      icon: p.custom || iconPath(p.icon),
    })
  await Promise.all([
    ...fonts.map((font) => document.fonts.load(font, 'Высадка Moon')),
    ...Object.entries(sources).map(async ([key, src]) => {
      if (src) images[key] = await load(src)
    }),
  ])
  const layer = (id: number) => {
    const [x, y] = assets[String(id) as keyof typeof assets]
    c.drawImage(images[id], x, y)
  }
  function picture(key: Frame, placeholder?: () => void) {
    const { x, y, width: w, height: h } = frames[key]
    c.save()
    c.beginPath()
    c.rect(x, y, w, h)
    c.clip()

    for (const item of p.stacks[key]) {
      if (!item.visible) continue
      const original = item.id === 'base'
      const img = images[original ? key : item.id]
      c.save()
      c.globalAlpha = item.opacity / 100
      c.translate(item.dx, item.dy)
      if (img) {
        const fit = original ? Math.max : Math.min
        const ratio = (fit(w / img.width, h / img.height) * item.scale) / 100
        const a = img.width * ratio,
          b = img.height * ratio
        const eventBase = original && key === 'photo'
        if (key === 'photo' && p.mono) c.filter = 'grayscale(1) contrast(1.08)'
        c.drawImage(
          img,
          x + (w - a) * (eventBase ? p.x / 100 : 0.5),
          y + (h - b) * (eventBase ? p.y / 100 : 0.5),
          a,
          b,
        )
      } else if (original) {
        c.translate(x + w / 2, y + h / 2)
        c.scale(item.scale / 100, item.scale / 100)
        c.translate(-x - w / 2, -y - h / 2)
        placeholder?.()
      }
      c.restore()
    }
    c.restore()
  }

  // Allow foreground artwork to overlap frames, keeping it inside the country canvas.
  function symbol(key: string, x: number, y: number, w: number, h: number, percent: number) {
    const img = images[key]
    const scale = (Math.min(w / img.width, h / img.height) * percent) / 100
    const width = img.width * scale,
      height = img.height * scale
    const left = Math.min(x + (w - width) / 2, 528 - width)
    const top = Math.max(0, y + (h - height) / 2)
    c.drawImage(img, left, top, width, height)
  }

  function text(
    value: string,
    x: number,
    y: number,
    w: number,
    size: number,
    align: CanvasTextAlign = 'left',
    color: string | CanvasGradient = '#fff',
    aldrich = false,
    truncate = false,
  ) {
    c.font = fontSpec(size, aldrich)
    if (truncate && c.measureText(value).width > w - 3) {
      const chars = Array.from(value)
      do {
        chars.pop()
        value = chars.join('').trimEnd() + '…'
      } while (chars.length && c.measureText(value).width > w - 3)
    }
    c.textAlign = align
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    c.strokeStyle = '#090909'
    c.lineWidth = 2.5
    c.strokeText(value, x, y, w)
    c.fillStyle = color
    c.fillText(value, x, y, w)
  }

  c.fillStyle = '#000'
  c.fillRect(0, 0, canvas.width, 524)
  if (p.country) {
    layer(60)
    layer(61)
    picture('flag', () => {
      for (let i = 0; i < 13; i++) {
        c.fillStyle = i % 2 ? 'white' : '#ad243a'
        c.fillRect(25, 11 + i * 4, 82, 4)
      }
      c.fillStyle = '#243466'
      c.fillRect(25, 11, 35, 28)
      c.fillStyle = 'white'
      for (let j = 0; j < 9; j++)
        for (let i = 0; i < 6 - (j % 2); i++)
          c.fillRect(Math.round(27 + i * 5.7 + (j % 2) * 3), Math.round(13 + j * 2.8), 2, 2)
    })

    layer(63)
    const start = 216

    const [badgeX, badgeY] = badgePosition(alliance.id) ?? [451, 9]

    const end = images.emblem ? badgeX - 5 : 511
    ;[p.name, alliance.name, p.leader].forEach((v, i) =>
      text(v, start, 20 + i * 17, end - start, 16, 'left', '#fff', false, i < 2),
    )

    picture('portrait', () => {
      c.fillStyle = '#435054'
      c.fillRect(8, 76, 115, 155)
      c.fillStyle = '#192225'
      c.beginPath()
      c.ellipse(65, 136, 27, 35, 0, 0, Math.PI * 2)
      c.fill()
      c.beginPath()
      c.arc(65, 228, 57, Math.PI, Math.PI * 2)
      c.fill()
    })

    layer(249)
    layer(251)
    let used = 0

    const angle = (units: number) => -2 * Math.PI * (units / fullChart)

    const ordered = [...p.shares].sort((a, b) => shareOrder(a) - shareOrder(b))

    for (const share of ordered) {
      const next = Math.min(fullChart, used + share.units)
      if (next <= used) continue
      c.beginPath()
      c.moveTo(178.5, 117.5)
      c.arc(178.5, 117.5, 32.5, angle(used), angle(next), true)
      c.closePath()
      c.fillStyle = share.color
      c.fill()
      used = next
    }

    layer(253)
    ;[p.party, p.ideology, p.elections].forEach((v, i) =>
      text(v, 238, 101 + i * 23, 270, 17, 'left', '#bad2cd', true, true),
    )

    layer(263)

    // Hard stops keep the original kerning, alignment and horizontal fit of the whole line.
    c.font = fontSpec(20, true)
    const natural = c.measureText(p.goal).width
    const half = Math.min(259, natural) / 2
    let paint: string | CanvasGradient = p.goalColors[0] ?? defaultColor
    if (natural && p.goalColors.some((color) => color !== p.goalColors[0])) {
      const gradient = c.createLinearGradient(372 - half, 0, 372 + half, 0)
      gradient.addColorStop(0, paint)
      for (let i = 1; i < p.goal.length; i++) {
        if (p.goalColors[i] === p.goalColors[i - 1]) continue
        const stop = Math.min(1, c.measureText(p.goal.slice(0, i)).width / natural)
        gradient.addColorStop(stop, p.goalColors[i - 1] ?? defaultColor)
        gradient.addColorStop(stop, p.goalColors[i] ?? defaultColor)
      }
      paint = gradient
    }

    text(p.goal, 372, 189, 259, 20, 'center', paint, true)
    layer(267)
    layer(344)

    symbol('icon', 143, 4, 70, 68, p.iconScale)
    if (images.emblem) {
      symbol(
        'emblem',
        badgeX,
        badgeY,
        alliance.id ? images.emblem.width : 60,
        alliance.id ? images.emblem.height : 60,
        p.emblemScale,
      )
    }

    if (p.focus) symbol('focus', 135, 163, 85, 68, p.focusScale)
    else text('★', 178, 198, 85, (46 * p.focusScale) / 100, 'center', '#dcc68f')
    c.translate(528, 0)
  }

  layer(47)
  text(p.title, 292, 30, 535, 20, 'center', '#bad2cd', true)

  picture('photo')
  if (p.lines) {
    c.globalCompositeOperation = 'overlay'
    layer(51)
    c.globalCompositeOperation = 'source-over'
  }
  layer(52)
  layer(54)
  layer(56)
  text(p.option, 292, 485, 204, 24, 'center')
  let rows: string[] = [],
    size = 24

  for (; size >= 9; size--) {
    c.font = fontSpec(size)
    rows = []
    for (const line of p.quote.trimEnd().split(/\r?\n/)) {
      let row = ''
      for (const word of line.trim().split(/\s+/)) {
        if (row && c.measureText(row + ' ' + word).width > 510) {
          rows.push(row)
          row = ''
        }
        if (row) row += ' '
        for (const char of word) {
          if (c.measureText(row + char).width > 510) {
            rows.push(row)
            row = ''
          }
          row += char
        }
      }
      rows.push(row)
    }
    if (!p.quote.trim()) rows = []
    if (p.author) rows.push('— ' + p.author)
    if (rows.length * size * 1.15 <= 124) break
  }

  const step = Math.min(size * 1.15, 122 / Math.max(1, rows.length))
  rows.forEach((row, i) => text(row, 558, 341 + step * i, 510, size, 'right'))
  return canvas
}
