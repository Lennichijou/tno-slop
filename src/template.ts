export { assets, icons, ideologies, badges } from '../assets/template.json'

export function templateImage(name: string) {
  return new URL(`../assets/template/${name}.png`, import.meta.url).href
}
