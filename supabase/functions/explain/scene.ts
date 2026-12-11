// Scene contract shared by the model (JSON schema + prompt) and the validator.
export const SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'ring', 'label', 'anchor'] as const
export const OPS = ['show', 'hide', 'move', 'spin', 'oscillate', 'pulse', 'color', 'flow', 'camera'] as const

const vec3OrNull = { type: ['array', 'null'], items: { type: 'number' } }

export const SCENE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'lang', 'parts', 'steps'],
  properties: {
    title: { type: 'string', description: 'Short title in the language of the question' },
    lang: { type: 'string', description: 'BCP-47 language of the question, e.g. "es" or "en"' },
    parts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'name', 'shape', 'color', 'pos', 'size', 'visible'],
        properties: {
          id: { type: 'string', description: 'unique slug' },
          name: { type: 'string', description: 'Human name. For "label" this is the exact text shown.' },
          shape: { type: 'string', enum: [...SHAPES] },
          color: { type: 'string', description: 'hex, e.g. #4fc3f7' },
          pos: { type: 'array', items: { type: 'number' }, description: '[x,y,z]' },
          size: { type: 'array', items: { type: 'number' }, description: '[w,h,d]; sphere/torus/ring: w = radius' },
          visible: { type: 'boolean', description: 'false = revealed later with "show"' },
        },
      },
    },
    steps: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['say', 'focus', 'ops'],
        properties: {
          say: { type: 'string', description: 'Narration, 12-22 words, same language as the question' },
          focus: { type: ['string', 'null'], description: 'part id circled on screen during this step' },
          ops: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['op', 'target', 'to', 'target2'],
              properties: {
                op: { type: 'string', enum: [...OPS] },
                target: { type: 'string', description: 'part id, or "camera" for op camera' },
                to: vec3OrNull,
                target2: { type: ['string', 'null'], description: 'flow: destination part id; color: hex' },
              },
            },
          },
        },
      },
    },
  },
} as const

export const SYSTEM_PROMPT = `You direct short animated 3D explainers, like a museum model brought to life.
Turn the user's question into a scene built ONLY from simple named parts, then 5-7 narrated steps.

Parts
- 6-10 parts. Fewer, well-shaped parts beat many. Each has a clear human name (Piston, Chloroplast, Router). Tapping a part asks about it, so names matter.
- shape "label": floating text; its name IS the exact text shown (write "Router", never "Label: Router"). At most 3 labels, short (1-2 words), just above what they name.
- Build ONE recognizable hero object (the volcano, the leaf, the router) from parts that touch and stack like a toy model, not a pile of unrelated blocks. Avoid giant boxes or rings that wrap everything.
- shape "anchor": invisible point, used as a start/end for particle flows (light entering, gas leaving, data arriving).
- Sizes: the main object 2-4 units, secondary parts 0.6-1.5, nothing under 0.3. Sphere/torus/ring use size[0] as radius.
- Layout for a PHONE held upright: keep everything within x -3..3, y -4..4, z -2..2. Prefer stacking vertically over long horizontal rows. Nothing overlaps unless it is physically inside (then make the outer part lighter so the inner one shows).
- Light, airy look on a white background. Use a soft harmonious palette: #8b7bff, #b6a8ff, #ff9ec7, #ffc9a8, #7fd0ff, #9be3c4, #ffe08a, #5b5bf6 (accent, only for the key part). No black, no grey slabs.

Steps
- 5-7 steps, about 100-140 words of narration in total, in the SAME language as the question (English question -> English, Spanish question -> Spanish). Simple words, like explaining to a curious friend.
- Each step: one idea, 1-3 ops, and "focus" = the part being talked about.
- Reveal progressively: start with few visible parts, "show" the rest as the story needs them.
- Motion must SHOW the mechanism, not decorate it:
  show/hide; move (to=[x,y,z]); spin (to=[rx,ry,rz] rad/s); oscillate (to=[dx,dy,dz] amplitude, e.g. a piston);
  pulse (glow); color (target2=hex); flow (particles from target to target2: energy, gas, light, data; at most one new flow per step, three in total);
  camera (to=[x,y,z] camera position, use at most twice).
- The last step sums up the whole idea in one sentence.`

type Scene = { title: string; parts: { id: string; shape: string; pos: number[]; size: number[] }[]; steps: { ops: { op: string; target: string; target2: string | null }[]; focus: string | null }[] }

// Returns a problem description, or null when the scene is safe to render.
export function validateScene(s: Scene): string | null {
  if (!s?.title || !Array.isArray(s.parts) || !Array.isArray(s.steps)) return 'missing fields'
  if (s.parts.length < 3 || s.parts.length > 24) return `bad part count ${s.parts.length}`
  if (s.steps.length < 3 || s.steps.length > 9) return `bad step count ${s.steps.length}`
  const ids = new Set(s.parts.map((p) => p.id))
  if (ids.size !== s.parts.length) return 'duplicate part ids'
  for (const p of s.parts) {
    if (!SHAPES.includes(p.shape as typeof SHAPES[number])) return `bad shape ${p.shape}`
    if (p.pos?.length !== 3 || p.pos.some((n) => !Number.isFinite(n) || Math.abs(n) > 50)) return `bad pos on ${p.id}`
  }
  for (const st of s.steps) {
    if (st.focus && !ids.has(st.focus)) return `unknown focus ${st.focus}`
    for (const op of st.ops) {
      if (op.op !== 'camera' && !ids.has(op.target)) return `unknown target ${op.target}`
      if (op.op === 'flow' && (!op.target2 || !ids.has(op.target2))) return `bad flow target2 ${op.target2}`
    }
  }
  return null
}
