# heyxavi: build plan (Builder Day 2026-12-10)

Ask anything, get a ~1 min real-time 3D explanation (three.js) with voice (Fish Audio).

## Milestones
- [x] M1 Scaffold Nuxt 4 (ssr:false) + @nuxt/ui + three, deploy to Cloudflare Pages (public URL)
- [x] M2 Supabase project: anon auth, `explanations` table + RLS, Storage bucket `voice`
- [x] M3 Edge Function `explain`: OpenAI Responses (strict json_schema, minimal reasoning) -> scene JSON, cache by question
- [x] M4 3D player: parts, ops (show/hide/move/spin/oscillate/pulse/color/flow/camera), auto-fit camera, hand-drawn focus circle, captions
- [x] M5 Tap a part -> follow-up question about that part
- [x] M6 Edge Function `speak`: Fish TTS per step -> Storage; play audio synced with steps
- [ ] M7 Ready-made GLB showcase (engine) with hand-labeled parts
- [x] M8 Realtime live gallery of recent questions + counter
- [ ] M9 Polish: ask bar, ⌘X shortcut, metadata/title/icon, mobile check

## Review
- 2026-12-10: live e2e passed on phone viewport: ask -> 3D scene (cache hit 0.7s, new ~10-25s) -> Fish voice per step (206 audio) -> tap a part -> follow-up scene. Security checks: no session 401, browser insert/upload/rpc blocked.
