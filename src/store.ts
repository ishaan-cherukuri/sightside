import type { Own } from './levels'
export type Action = 'left' | 'right' | 'reverse' | 'forward' | 'view' | 'look' | 'path' | 'demo' | 'slide' | 'restart' | 'pause'
export const ACTIONS: [Action, string][] = [['left', 'Turn wheel left'], ['right', 'Turn wheel right'], ['reverse', 'Reverse'], ['forward', 'Forward'], ['view', 'Cab or overhead'], ['look', 'Get out and look'], ['path', 'Path line'], ['demo', 'Show me'], ['slide', 'Slide tandems'], ['restart', 'Start over'], ['pause', 'Pause']]
export const KEYS: Record<Action, string[]> = {
  left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], reverse: ['KeyS', 'ArrowDown'], forward: ['KeyW', 'ArrowUp'],
  view: ['KeyV'], look: ['KeyL'], path: ['KeyP'], demo: ['KeyM'], slide: ['KeyT'], restart: ['KeyR'], pause: ['Escape'],
}
export interface Settings { music: number; sfx: number; text: number; calm: boolean; captions: boolean; center: boolean; hand: boolean; slow: boolean; metric: boolean; keys: Record<Action, string[]> }
export interface Save { v: 1; stamps: Record<string, [number, number, number, number]>; ended: boolean; own?: Own; settings: Settings }
const KEY = 'sightside'
const fresh = (): Save => ({ v: 1, stamps: {}, ended: false, settings: { music: 0.5, sfx: 0.8, text: 1, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, captions: true, center: false, hand: false, slow: false, metric: !/^en-(US|LR)|^my/i.test(navigator.language), keys: structuredClone(KEYS) } })
function read(): Save {
  const f = fresh()
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (s?.v === 1) return { ...f, ...s, settings: { ...f.settings, ...s.settings, keys: { ...f.settings.keys, ...s.settings?.keys } } }
  } catch { /* blocked or damaged storage: start fresh */ }
  return f
}
export const save = read()
export const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)) } catch { /* private mode: play without saving */ } }
export const keyName = (c: string) => c.replace(/^Key|^Digit/, '').replace('ArrowLeft', '←').replace('ArrowRight', '→').replace('ArrowUp', '↑').replace('ArrowDown', '↓').replace('Escape', 'Esc')
