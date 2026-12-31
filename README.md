# Sightside

**Learn to back up a trailer, without a trailer.** Free, in the browser, on a phone or a computer.

Play: **https://sightside.vercel.app**

![Backing a utility trailer around a corner, with live mirrors and a mark on the wheel](docs/overhead.jpg)

## The problem

A trailer goes the opposite way from the wheel. You can only learn that by doing it, and doing it takes a rig, an empty lot and someone patient. Mistakes cost money and happen in front of people. The complaints this was built from are in [RESEARCH.md](RESEARCH.md).

## Who it helps

- CDL students who need more backing time than the school gives them
- New camper owners who dread the campsite with an audience
- First-time boat owners who dread the ramp

## What it does

- 26 jobs in five places: a closed drive-in, a campground, a boat ramp, a practice range and a loading dock at night
- Six trailers, from a small utility trailer to a 53-foot semi trailer, each bending at its own speed
- Two working mirrors. Play from above, or from the cab with only the mirrors
- A guide that marks where to hold the bottom of the wheel, and turns itself off as you learn
- **Show me**: any job driven for you, with captions explaining each move
- **Your spot**: enter the width, angle and room of your real driveway or campsite, practice it, and share the link

![The cab view with both mirrors](docs/cab.jpg)

## What it does not do

It is a practice game, not driving instruction. It models low-speed steering on flat ground. It does not model slope, tire slip, load shift, brakes or your exact rig. The range uses CDL-style layouts, not any state's official test. No study shows that this game improves real backing. Use a real spotter, and get out and look.

## Run it

```
npm install
npm run dev
npm test          # every job is driven start to finish, and a slow beginner follows the guide
npm run build
npm run preview   # then: node scripts/play.mjs, scripts/check.mjs, scripts/listen.mjs
```

TypeScript, three.js and Vite. No server and no tracking. Progress stays in your browser. Sources are listed in [CREDITS.md](CREDITS.md).

## Tell us

[What's still annoying about this?](https://github.com/ishaan-cherukuri/sightside/issues/new?title=What%27s%20still%20annoying%20about%20this%3F)
