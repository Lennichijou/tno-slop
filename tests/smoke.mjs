import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const url = process.env.URL || 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'msedge' })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  const issues = []
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('request', (req) => {
    if (req.url().startsWith('http') && !req.url().startsWith(url + '/')) issues.push(req.url())
  })
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.url())
  })
  await page.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.fillText
    window.labels = {}
    CanvasRenderingContext2D.prototype.fillText = function (value, x, y, w) {
      window.labels[y] = { value, x, w, font: this.font, color: this.fillStyle }
      return original.call(this, value, x, y, w)
    }
  })
  await page.goto(url)
  assert.equal(await page.title(), 'TNO Slop Editor')
  assert.equal(await page.getByLabel('Title', { exact: true }).inputValue(), 'THE MOON LANDING')
  await page.getByLabel('Language').selectOption('ru')
  const click = (text) => page.getByText(text, { exact: true }).click()
  async function png(width) {
    await page.waitForSelector(`canvas[width="${width}"]`)
    const download = page.waitForEvent('download')
    await click('Экспорт PNG')
    const data = await readFile(await (await download).path())
    assert.equal(data.toString('ascii', 1, 4), 'PNG')
    assert.equal(data.readUInt32BE(16), width)
    assert.equal(data.readUInt32BE(20), 524)
    return data
  }
  await png(585)
  const [quote, author] = await page.evaluate(() => [
    window.labels[341],
    Object.values(window.labels).find((row) => row.value.startsWith('— ')),
  ])
  assert.equal(quote.font, author.font)
  assert.equal(quote.color, author.color)
  const spacing = await page.evaluate(() => {
    const entries = Object.entries(window.labels)
    const y = (prefix) => Number(entries.find(([, row]) => row.value.startsWith(prefix))[0])
    return [y('THE MOON'), y('one giant') - 341, y('— ') - y('one giant')]
  })
  assert.equal(spacing[0], 30)
  assert(Math.abs(spacing[1] - spacing[2]) < 0.01)
  await page.getByRole('textbox', { name: 'Цитата', exact: true }).fill('Test\n' + 'W'.repeat(90))
  await png(585)
  assert(
    await page.evaluate(
      () => Object.values(window.labels).filter((row) => /^W+$/.test(row.value)).length > 1,
    ),
  )
  await page.keyboard.press('Control+z')
  await click('Страна')
  await click('Добавить страну')
  let before = await png(1113)
  await click('Добавить долю')
  await page.getByLabel('Влияние 1').fill('62.25')
  await click('Добавить долю')
  await page.getByLabel('Влияние 2').fill('85')
  assert.equal(await page.getByLabel('Влияние 2').inputValue(), '37.75')
  assert(await page.getByText('Добавить долю').isDisabled())
  const firstIdeology = page.getByLabel('Идеология партии 1')
  assert.equal(await firstIdeology.locator('option').count(), 13)
  await firstIdeology.selectOption('11')
  await page.getByLabel('Идеология партии 2').selectOption('0')
  assert.equal(await page.getByLabel('Цвет 1').inputValue(), '#6d0000')
  assert.equal(await page.getByLabel('Цвет 2').inputValue(), '#34194f')
  assert(!(await png(1113)).equals(before))
  const sectors = await page.evaluate(() => {
    const ctx = document.querySelector('canvas').getContext('2d')
    return [110, 125].map((y) => Array.from(ctx.getImageData(191, y, 1, 1).data).slice(0, 3))
  })
  assert.deepEqual(sectors, [
    [52, 25, 79],
    [109, 0, 0],
  ])
  await page.getByTitle('Удалить партию 2').click()
  assert(await page.getByText('Добавить долю').isEnabled())
  const alliance = page.getByRole('combobox', { name: 'Альянс', exact: true })
  await alliance.selectOption('270')
  await page.getByLabel('Статус в альянсе').selectOption('280')
  const preset = await png(1113)
  assert(!preset.equals(before))
  for (const label of ['Название страны', 'Название альянса', 'Идеология', 'Партия', 'Выборы']) {
    await page.getByRole('textbox', { name: label, exact: true }).fill('Ш'.repeat(80))
  }
  await png(1113)
  const labels = await page.evaluate(() => [20, 37, 101, 124, 147].map((y) => window.labels[y].value))
  assert(labels.every((value) => value.endsWith('…')))
  const header = () => page.evaluate(() => [20, 37, 54].map((y) => window.labels[y]))
  const fixed = await header()
  for (const scale of ['150', '25', '100']) {
    await page.locator('#iconScale').fill(scale)
    await page.locator('#emblemScale').fill(scale)
    await png(1113)
    assert.deepEqual(await header(), fixed)
  }
  await alliance.selectOption('0')
  assert(!(await png(1113)).equals(preset))
  await alliance.selectOption('-1')
  await page.getByLabel('Название альянса').fill('Лунный союз')
  await page.getByLabel('Эмблема альянса', { exact: true }).selectOption('294')
  before = await png(1113)
  for (const [label, src] of [
    ['Своя эмблема альянса', 'faction270'],
    ['Своя иконка идеологии', 'icon0'],
    ['Иконка нац. фокуса', 'icon45'],
  ]) {
    const chooser = page.waitForEvent('filechooser')
    await click(label)
    await (await chooser).setFiles(`assets/template/${src}.png`)
    await page.locator('.file').filter({ hasText: label }).locator('img').waitFor()
    const after = await png(1113)
    assert(!after.equals(before))
    before = after
  }
  for (const key of ['iconScale', 'focusScale', 'emblemScale']) {
    await page.locator('#' + key).fill('65')
    const scaled = await png(1113)
    assert(!scaled.equals(before), key)
    before = scaled
  }
  const focus = page.getByLabel('Национальный фокус', { exact: true })
  await focus.fill('Apollo Program')
  await focus.evaluate((el) => el.setSelectionRange(0, 6))
  await page.getByTitle('#ff6868', { exact: true }).click()
  const colored = await png(1113)
  assert(!colored.equals(before))
  await focus.evaluate((el) => el.setSelectionRange(7, 14))
  await page.getByTitle('#63cfff', { exact: true }).click()
  before = await png(1113)
  assert(!before.equals(colored))
  const counts = await page.evaluate(() => {
    const pixels = document.querySelector('canvas').getContext('2d').getImageData(240, 170, 265, 34).data
    let red = 0,
      blue = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] > 240 && pixels[i + 2] < 130) red++
      if (pixels[i + 2] > 240 && pixels[i] < 130) blue++
    }
    return [red, blue]
  })
  assert(
    counts.every((n) => n > 5),
    String(counts),
  )
  await page.reload()
  assert((await png(1113)).equals(before))

  const canvas = await page.locator('canvas').boundingBox()
  const ratio = canvas.width / 1113
  for (const [area, x, y] of [
    ['photo', 750, 180],
    ['portrait', 50, 140],
    ['flag', 55, 32],
  ]) {
    const left = canvas.x + x * ratio,
      top = canvas.y + y * ratio
    await page.mouse.move(left, top)
    await page.mouse.down()
    await page.mouse.move(left + 12 * ratio, top + 7 * ratio, { steps: 5 })
    await page.mouse.up()
    assert.equal(await page.locator('.layers select').inputValue(), area)
    assert.equal(await page.getByRole('slider', { name: 'X', exact: true }).inputValue(), '12')
    assert(!(await png(1113)).equals(before))
    await page.keyboard.press('Control+z')
    assert((await png(1113)).equals(before))
    const chooser = page.waitForEvent('filechooser')
    await click('Добавить слой')
    await (await chooser).setFiles('assets/template/icon45.png')
    await page.locator('.layer-row [aria-pressed=true]').filter({ hasText: 'icon45.png' }).waitFor()
    const added = await png(1113)
    assert(!added.equals(before))
    await page.getByTitle('На слой ниже').click()
    assert((await png(1113)).equals(before))
    await page.getByTitle('На слой выше').click()
    await page.getByRole('slider', { name: 'Непрозрачность' }).fill('55')
    before = await png(1113)
    assert(!before.equals(added))
  }
  await page.reload()
  assert((await png(1113)).equals(before))
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByLabel('Заголовок').fill('Тест')
  await page.keyboard.press('Control+z')
  assert.equal(await page.getByLabel('Заголовок').inputValue(), 'THE MOON LANDING')
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(issues, [])
  console.log('PNG, uploads, local draft, undo, mobile width and network checks passed')
} finally {
  await browser.close()
}
