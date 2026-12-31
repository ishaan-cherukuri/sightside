# Launch kit

Rules were read on 2026-12-31. Rules change, so look again before posting. Post in one place at a time and answer every reply.

**Skipped because they ban it:** TruckersReport ("No Advertising", including your own website; older rule text) and iBoats (no solicitation, no direct commercial links).
**Skipped because the rules could not be read:** Reddit, The Hull Truth, iRV2, Forest River Forums, AirForums, TractorByNet. Read their rules yourself before posting there.

Only Hacker News clearly allows a post like this. For the other four, **message a moderator first**.

## 1. Class A Drivers, "Anything and Everything"
https://www.classadrivers.com/forum/ | Best fit for CDL students.
**Rules seen:** the product review board says "No sales pitches or ads. Spam will be removed and spammers will be banned". The general posting rules were not readable. **Ask first.**

> **Free practice for alley docking. Tell me what's wrong with it.**
>
> A lot of students say they get too little backing time before the test. I built a free browser game for practicing it: straight line, offset, parallel and alley dock with a 53, plus a dock yard at night. The mirrors work, and you can stay in the cab the whole time.
>
> No signup, no ads, nothing to buy. The layouts are CDL-style, not any state's official test.
>
> I'd like criticism from people who back for a living. Does the trailer react at the right speed? What would teach a student the wrong habit?
> https://sightside.vercel.app/?job=range-alley

## 2. The RV Forum
https://www.rvforum.net/threads/community-rules.917716/
**Rules seen:** no links to a commercial website. "Our user base is not a resource to be 'mined' by individuals, groups, or businesses, for profit or not for profit." **Ask first.**

> **Backing into a site with people watching: would this have helped you?**
>
> Backing in while the neighbors watch seems to be a common reason people avoid tighter campgrounds. I built a free game to practice it at home. You can enter the width, angle and road room of a real site and try it before you get there.
>
> It runs in the browser with no account. It is not a substitute for a real spotter.
>
> What does it get wrong about a real campsite?
> https://sightside.vercel.app/?job=site-4

## 3. Good Sam Community
https://community.goodsam.com/forums/announcements/good-sam-community-guidelines-2877206
**Rules seen:** "Refrain also from posting advertisements or solicitations of business". No rule on free projects. **Ask first.**

> **Which way do I turn the wheel? A free way to practice**
>
> The part that trips people up is that the trailer goes the opposite way. I built a free browser game that shows where to hold the bottom of the wheel, then takes that help away.
>
> No account and nothing for sale. If you taught someone to back a travel trailer, what did you tell them that this leaves out?
> https://sightside.vercel.app

## 4. Boatered
https://www.boatered.com/help/terms/
**Rules seen:** no advertising rule, but nothing "spam or spam-like". **Ask first.**

> **Practice for the boat ramp, before the Saturday line**
>
> Short boat trailers turn fast, and the ramp is a bad place to find that out. I built a free browser game with an empty ramp, a tight one, and a busy one with a truck honking behind you.
>
> It is flat: it does not model the slope or a wet ramp. Is it still useful to a first-time owner, or does that miss the hard part?
> https://sightside.vercel.app/?job=empty-ramp

## 5. Show HN
https://news.ycombinator.com/showhn.html
**Rules seen:** allowed for something people can try, that you "worked on personally" and will discuss. No signup walls. Don't ask for upvotes. **"Don't post generated text or AI-edited text."** So there is no draft here: write it yourself, and be straight about how it was built if asked. Facts you can use:

- Title format: `Show HN: Sightside – <what it is, in your words>`
- Every job's demo is found by driving out of the spot and playing it backwards, which works because slow steering is reversible
- Past a certain fold angle, steering cannot straighten a trailer in reverse; the gauge marks that angle for each rig
- Testing with a simulated beginner who reacts half a second late showed that left/right commands made people jackknife, and a target mark on the wheel fixed it
- three.js, no server, 26 jobs

## Message for 10 people who have the problem

> Hi, I built a free game for practicing backing up a trailer, and I'm looking for people who find it hard. Could you try it for five minutes and tell me where you got stuck? No account needed: https://sightside.vercel.app

Ask them:
1. When did you last have to back up a trailer, and what happened?
2. How do you practice or prepare now?
3. What do you do when it starts going wrong?

## 20-second video

| Time | Shot | On screen |
| --- | --- | --- |
| 0 to 3 s | Overhead, a camper folds up at a campsite while the neighbors watch | "Everybody's watching." |
| 3 to 7 s | First job on a phone, thumb moves the bottom of the wheel to the white mark | "Bottom of the wheel, where you want the tail." |
| 7 to 12 s | Cab view, the spot slides into the driver's mirror | "Then do it with only the mirrors." |
| 12 to 16 s | Your Spot: narrow the width, press Drive it | "Practice your own driveway." |
| 16 to 20 s | The brake sets and the stamps land | "Sightside. Free. sightside.vercel.app" |

## The first 7 days

Turn on Vercel Web Analytics first (steps in DECISIONS.md). It counts visits only, not finished jobs, so ask people directly for the rest.

| Watch | Continue | Change | Drop |
| --- | --- | --- | --- |
| Of 10 people you message, how many finish "Around the corner" | 6 or more | 3 to 5: watch one of them play and fix where they stop | 2 or fewer after a fix |
| People who say they used it before a real trip or test | 2 or more | 1 | 0 |
| Issues or replies naming a specific fault | 5 or more | 1 to 4: ask more people | 0 from 100+ visitors |
| Visitors who come back on another day | 15% or more | 5 to 15% | under 5% |

These cut-offs are judgment calls, not benchmarks.
