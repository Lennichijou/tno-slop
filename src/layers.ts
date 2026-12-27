export const frames = {
  photo: { x: 6, y: 51, width: 573, height: 455 },
  portrait: { x: 8, y: 76, width: 115, height: 155 },
  flag: { x: 25, y: 11, width: 82, height: 52 },
}

export type Frame = keyof typeof frames
export const frameKeys = Object.keys(frames) as Frame[]
export const placement = { dx: 0, dy: 0, scale: 100, opacity: 100 }
export const base = { ...placement, id: 'base', name: '', src: '', visible: true }
export type ImageLayer = typeof base
export type Stacks = Record<Frame, ImageLayer[]>

export function newStacks(scale = 100): Stacks {
  return { photo: [{ ...base, scale }], portrait: [{ ...base }], flag: [{ ...base }] }
}

export function patchLayer(
  stacks: Stacks,
  frame: Frame,
  id: string,
  patch: Partial<ImageLayer>,
): Stacks {
  return {
    ...stacks,
    [frame]: stacks[frame].map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)),
  }
}

export function frameAt(x: number, y: number, country: boolean) {
  return frameKeys.find((key) => {
    if (!country && key !== 'photo') return false
    const rect = frames[key]
    const left = rect.x + (country && key === 'photo' ? 528 : 0)
    return x >= left && x < left + rect.width && y >= rect.y && y < rect.y + rect.height
  })
}
