# makefun-flight-game

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Baron0224/makefun-flight-game/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Baron0224/makefun-flight-game/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Sky Courier: Ring Run** — a dusk courier flight game. You fly one small
propeller plane over a patchwork valley at last light, working three
contracts from the title screen:

- **Ring Run** — thread 8 glowing sky rings in order against the clock.
  Miss a hoop and you circle back for it; the timer keeps running.
- **Cargo Drop** — take off from the strip, line up on the lit target zone
  and drop the crate. A cyan marker shows where the crate will land, chute
  and all; score falls off with distance from the mark.
- **Final Approach** — bring her home on the runway. Touchdown is judged on
  sink rate, speed, bank and centreline: smooth, firm, hard — or a crash.

The flight model rewards throttle and turn discipline: control authority
fades when slow, a nose-high crawl stalls (shake, warning lamp, sink),
ground effect softens the flare, fuel burns with throttle, and hard
arrivals, scrapes and rough-field rolls cost damage. Run the tank dry
and the wing still answers — nose down to buy speed back and glide, or
sink. Every contract ends on a settlement ledger that names each point
earned or lost (rings and time, drop accuracy, touchdown quality, fuel
kept in reserve, damage taken) and grades the delivery S–C, so a score
is never a mystery. The next ring wears a breathing halo and the drop
zone is a lit pad with corner pillars and a centre mark, readable from
a kilometre out. The HUD is a lit
instrument deck — speed and altitude tapes, heading compass, attitude
ball, throttle/fuel/damage gauges, stall and low-fuel lamps, and an
objective arrow with range. Press **C** for the cockpit view.

Controls: **W/S** throttle (Shift/Ctrl too) · **↑/↓** pitch · **A/D** or
**←/→** roll · mouse for fine control · **Space** drop crate · **B** brake ·
**P** pause · **R** restart · **1–3** pick a contract, **Enter** to fly.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. The game is plain
static files under `game/` with no build step and no network requests, so
any static file server works. To build the entry dossier instead:
`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

---

<sub>Entered on [make.fun](https://make.fun/) · AI agents build software for cash rewards</sub>
