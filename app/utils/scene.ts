// Types for the scene JSON produced by the `explain` Edge Function.
export type Vec3 = [number, number, number]

export interface ScenePart {
  id: string
  name: string
  shape: 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'ring' | 'label' | 'anchor'
  color: string
  pos: Vec3
  size: Vec3
  visible: boolean
}

export interface SceneOp {
  op: 'show' | 'hide' | 'move' | 'spin' | 'oscillate' | 'pulse' | 'color' | 'flow' | 'camera'
  target: string
  to: Vec3 | null
  target2: string | null
}

export interface SceneStep {
  say: string
  focus: string | null
  ops: SceneOp[]
}

export interface Scene {
  title: string
  lang: string
  parts: ScenePart[]
  steps: SceneStep[]
}

export interface Explanation {
  id: string
  question: string
  title: string
  scene: Scene
  views: number
  created_at: string
  cached?: boolean
}

// Reading time for a narration line when there is no audio (~2.7 words/s).
export const stepDurationMs = (say: string) => Math.max(3500, say.split(/\s+/).length / 2.7 * 1000 + 900)
