# Decisions

- **Game, not app.** The missing thing is repetition, not information.
- **Nothing is locked.** Locked levels were a top complaint and a CDL student needs the range today. Progress comes from new rigs, places and tools.
- **2D motion, 3D view.** Low-speed trailer motion is planar geometry; a physics engine would add drift the real thing doesn't have.
- **Demos come from driving out.** Low-speed motion is reversible, so the game drives forward out of the spot and plays it backwards. Every job, including custom spots, gets an honest demo and a start position that can be solved.
- **No timer pressure.** Rushing is how people in the sources got hurt or broke things. Time is not scored.
- **CDL-style, not official.** States use different layouts.
- **No analytics tonight.** Vercel Analytics has to be switched on in the dashboard.

## Found by testing (2026-12-31)

- **Left/right commands made beginners jackknife.** A simulated player who did exactly what the coach said, half a second late, failed most jobs. Replaced with a mark on the wheel rim, judged 0.45 s ahead, plus a slower pace while the guide is on. That player now parks 12 tested jobs. It is a unit test.
- **Nothing interrupts the coach.** The radio line, the pull-up message and the cone message used to hide "go forward" at the worst moment, and "One row over" became a trap. They now give way while the guide is on. `scripts/coached.mjs` plays six guided jobs by reading only the words on screen.
- **In reverse, the steer keys move the bottom of the wheel.** "Bottom of the wheel right" and the right arrow used to disagree. Forward steering is normal. There is a setting to turn it off.
- **The on-screen wheel turns 120 degrees each way, not 270.** Past a half turn the bottom grip appears on the wrong side.
- **No wheel mark on the parallel job.** The tractor has to line up too, and the mark can't teach that.
- **Known limit:** on "The dogleg" and "Blind side, raining" the mark is not enough for a very slow reaction. The guide starts off there, and "Show me" works.

## Five weakest things, and what was done

1. Coaching didn't work for slow reactions: wheel mark, look-ahead, slower pace.
2. The radio line and the pedals covered the truck and the spot: the camera now fits both inside the clear part of the screen.
3. The cab view was blocked by the hood and the windshield: moved the eye, brightened nights.
4. The guide gave up inches from the dock, and three jobs left no margin: new retry rule, wider approaches.
5. People could struggle without knowing help existed: after a rough run the game offers the guide and the demo.

## Visitor counts (needs the owner)

Not switched on, because it needs a click in the dashboard. Vercel > project sightside > Analytics > Enable. Then `npm i @vercel/analytics`, and in `src/main.ts` add `import { inject } from '@vercel/analytics'; inject()`. It uses no cookies.
