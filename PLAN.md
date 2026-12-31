# Plan

**Problem:** people learning to back a trailer can't get enough low-stakes practice.

## Each feature answers a complaint

| Feature | Complaint |
|---|---|
| Runs from a link, free, no locked levels, no ads | Paywalled levels, ads over the truck |
| Correct articulation, four kinds of rig | "Couldn't figure out the physics"; unrealistic short trailers |
| Working left and right mirrors, cab view | "Learn to back with your mirrors"; other tools are top-down only |
| "Show me": the truck drives it, and you see the wheel move | "I wish this had videos on how to perform the maneuver"; "never said why" |
| Fold gauge that marks the point of no return | Jackknifing; not knowing when to pull forward |
| Pull-ups are free up to a number, shown plainly | Panic about restarting; how the test really scores |
| Spotter with real hand signals | "Vague hand signals" |
| Onlookers who honk and cost you nothing | "Anxiety when people are watching me" |
| Build your own spot, shared as a link | "Customize your own maps to simulate real situations"; the U-Haul in the apartment complex |
| Keys, wheel drag, touch and gamepad; landscape and portrait | Glitchy sliders, no arrow keys, no landscape |
| Sight side and blind side both practised | Trainer insisting on one setup |

Needed for fun rather than by a complaint: five places, a short story with an ending, stamps, music.

## First 30 seconds
Title shows a rig in the world. One button, "Start backing". Level one is already lined up: hold one key and the trailer rolls
toward a marked spot. It drifts, so you correct. One line of text at a time.

## Smallest version that solves it
Rig motion, mirrors, 26 jobs across 5 places, demo, own-spot builder.

**Cut:** engine and gears, traffic driving, truck customisation, leaderboards, accounts, doubles and triples, forward-only test
exercises, random endless mode (own-spot covers it).

## Why return or share
Your real spot saved as a link; stamps for mirrors-only runs; sending a friend a driveway to beat.

## Stack
Vite, TypeScript, three.js. No backend: progress in local storage, custom spots in the URL. Static hosting on Vercel.

## Milestones
1. Motion, planner and headless playthrough of a level
2. Playable level with mirrors, deployed
3. All jobs, verified by a bot
4. Audio, story, settings, own spot
5. Test, polish, launch kit

Later nights if needed: trained-user feedback on steering feel, more rigs, forward exercises.
