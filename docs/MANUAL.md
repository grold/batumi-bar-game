# Pinta Bar Batumi — Player & Feature Manual

Complete reference of all in-game features in **ПИНТА БАР • ბათუმი** (`game/src/`).

---

## 1. Starting State & Core Loop

You play as **Valeko** during an evening out at Pinta Bar in Batumi, Georgia.

- **Starting stats:** `120₾` cash · `300₾` TBC card balance · `0` Respect · `100` HP · `0%` Buzz · `0` Trouble Stars · `0%` Hangover.
- **Batumi Legend milestone:** Reaching `200` Respect grants a one-time **`+50₾` bar credit** and a Legend toast.
- **Core loop:** Order pours from Mikhail `'grold'` → sip to build Respect and Buzz → play mini-games to earn or bet `₾` → handle trouble/brawls with Boris and regulars → step outside or wake up on **Batumi Boulevard** to clear Hangover.

---

## 2. Controls

### Desktop
| Input | Action |
|---|---|
| `WASD` / `Arrow` keys | Move (relative to camera facing) |
| `Shift` | Sprint |
| `Q` / `C` | Rotate camera left / right |
| Mouse drag | Orbit camera |
| Double-click canvas | Toggle Pointer Lock camera |
| `E` | Interact (order, talk, sit/stand, bar stool, bar dance, ATM, mini-games, doors, benches) / close active menu |
| `F` or `Space` | Take a sip of the held drink |
| `G` | Punch (right cross with hit-stop & knockback; disabled while seated or crawling) |
| `H` | Wave & drop a toast bubble |
| `B` | Toggle Quick Emote wheel (`Gaumarjos!`, `Dance`, `Toast`, `Cheers!`) |
| `P` | Toggle HUD-free **Photo Mode** (narrower FOV: `49°` booth / `53°` roam vs `58°` default; `Esc` exits) |
| `Enter` / `T` (in Photo Mode) | Save the photo / pin the last saved photo to the Booth #2 wall |
| `V` | **Tap** while moving to dodge-dash (with i-frames); **hold** to block (`75%` damage reduction) |
| `1`–`9` | Pick numbered option in any open menu |
| `M` | Mute / unmute all audio |
| `Esc` | Close menu → Pause → Resume |
| `Enter` / `Space` | Start on Title screen; Wake Up on `WASTED` / `KO'D`; Restart on `BUSTED` |
| `R` | Restart a fresh night on `WASTED` / `KO'D` / `BUSTED` |

### Mobile / Touch Controls (`touch_controls.js`)
Auto-shown on touch/coarse-pointer devices or viewports `<= 820px` wide (hidden when menus, mini-games, pause, or end overlays are open):
- **Left virtual analog joystick:** Move (`0.12` deadzone); pushing to outer ring (`>= 0.86`) sprints.
- **Empty canvas drag:** Orbit camera (multi-touch safe).
- **Right action cluster:** `E` (`ACT`, shows live prompt hint), `F` (`DRINK`), `G` (`PUNCH`), `V` (tap `DODGE`, hold `180ms+` to block).
- **Top pills:** `II PAUSE` and `M AUDIO`.
- **In Photo Mode:** round shutter button on the right saves the photo; tap `PIN TO BOOTH WALL` to pin it.

---

## 3. Drinks, Buzz, Crawl Mode & Hangover

Order at the bar counter (wide zone: `x ∈ [-4.5, 3.5]`, `z ∈ [-2.4, -0.85]`) or from Booth #2. Glasses ride upright in Valeko's hand socket and drain visibly with each sip.

| Item | Price | Sips | Buzz / sip | Respect / sip | Trouble Δ | Notes |
|---|---:|---:|---:|---:|---:|---|
| **Пинта Тёмное** | `12₾` | 4 | `+5.5%` | `+7` | `-0.15` | Signature roasted dark stout (`+22%` total buzz) |
| **Amber Ale** | `14₾` | 4 | `+4.5%` | `+5.5` | `-0.10` | Caramel copper ale (`+18%` total buzz) |
| **Hazy Wheat** | `14₾` | 4 | `+4.0%` | `+5` | `-0.10` | Unfiltered citrus wheat (`+16%` total buzz) |
| **Golden Lager** | `10₾` | 4 | `+3.0%` | `+3.5` | `-0.10` | Crisp Batumi pour (`+12%` total buzz) |
| **Tasting Flight (4)** | `32₾` | 6 | `+6.0%` | `+9` | `-0.30` | Hero pine board (`+36%` total buzz, `+54` sip rep) |
| **Borjomi & Khachapuri** | `6₾` | 3 | `-7.5%` | `+2` | `-0.45` | Sobers up, cools Boris, `-65%` Hangover & `+35 HP` on order |

**Wine List** (opens from Mikhail's menu and from booth table service; poured in a stemmed glass):

| Wine | Price | Sips | Buzz / sip | Respect / sip | Trouble Δ | Notes |
|---|---:|---:|---:|---:|---:|---|
| **Saperavi** | `16₾` | 4 | `+5.0%` | `+8` | `-0.15` | Dark Kakheti red (`+20%` total buzz, `+32` sip rep) |
| **Rkatsiteli** | `14₾` | 4 | `+3.5%` | `+6` | `-0.10` | Amber qvevri white (`+14%` total buzz, `+24` sip rep) |
| **House Pour** | `7₾` | 2 | `+4.0%` | `+3` | `-0.05` | Small glass of table red (`+8%` total buzz, `+6` sip rep) |

Happy Hour and Dinamo match promos discount wine like every other drink. The Golden Pint Mug cosmetic stays beer-only.

Ordering grants `+8` Respect (`+4` for Borjomi & Khachapuri), or `+16` when ordering your own flight at Booth #2.

### Night Bar Tab (`bar_tab.js`)
Mikhail `'grold'` will run a **night tab** separate from the VIP panel's saved-progress "Persistent Bar Tab".
- **Tab →:** opens Mikhail's night-tab submenu from the draft, wine, and Booth #1 table-service menus so those menus stay within the `1–9` shortcuts. **Put it on my tab** charges by choice; cash-short pours also go on the tab automatically. Credit is `60₾`, or `90₾` at Batumi Legend (`200` Respect). Charges that would exceed remaining credit are refused.
- **HUD / pause / menus:** when the open tab is `> 0₾`, a **TAB** row appears on the HUD and pause card, and bar menus show `Tab: N₾`.
- **Settle Tab:** pay the full balance from cash at Mikhail's menus. A clean settle (no slip-out, including after a reload) grants `+8` Respect. If cash is short, the toast points you to the TBC Bank ATM.
- **South Door:** an unpaid tab replaces a quiet exit with **Settle Tab with Mikhail** and **Slip Out Unpaid**. Slipping out adds Trouble up to the Boris chase threshold (`2★`), alerts Boris, and keeps the debt flagged in `pinta_bar_progression_v1` (`unpaidTab`, `tabSlippedOut`) for the next night or visit.
- **WASTED / KO'D / BUSTED:** remaining cash is applied to the tab automatically. Leftover debt stays flagged. Movement and menus stay available — the tab never soft-locks a night. **Restart** restores playable cash from saved progress and keeps any unpaid tab.

### Buzz Thresholds
- **Passive decay:** `-0.22% / s`.
- **`>= 24%`:** Drunken camera sway, dutch roll, and CSS vignette/ghost overlay scale with Buzz.
- **`>= 28%`:** Lateral walking stumble drift.
- **`>= 30%`:** Bumping into NPCs triggers complaints and Trouble (`+0.42`, or `+0.72` at `>= 55%`; sprinting also triggers bumps).
- **`>= 42%`:** Walking switches to `Stagger` animation.
- **`>= 48%`:** Chance to burp after sips; **`>= 52%`:** periodic hiccups/burps and slurred toasts every `9–17s`.
- **`>= 50%` — Crawl Mode:** Drops to hands-and-knees (`crawlSpeed = 1.35`, `crawlSprintSpeed = 1.95`); punching is blocked (`TOO DRUNK TO PUNCH!`). Stands back up below `48%` (`2%` hysteresis).
- **`100%` — WASTED:** `1.65s` slow-mo ragdoll collapse → end screen with **Wake Up on Boulevard** (respawns outside with `100%` Hangover) or **New Night (`R`)**.

### Hangover
- Applied when waking up on Batumi Boulevard after `WASTED` (`100%`) or `KO'D` (`+45%`, capped at `100%`).
- Slows sprint to `0.78×` with gentle screen drift and displays a dedicated **HANGOVER** bar on the HUD.
- Decays passively at **`0.8% / s` indoors** and **`2.6% / s` (~3× faster) outdoors** on Batumi Boulevard.
- Instant relief: **Sea Air bench** (`-32%`, or `-12%` on a wet bench during Batumi rain), **Alexey's Khachapuri** (`-18%`), **Borjomi & Khachapuri** (`-65%`).

---

## 4. Cast, Signature Props & Interactions

All 5 NPCs roam autonomously along collision-safe patrol loops, pause and face Valeko when spoken to, and emit ambient chatter bubbles when you linger nearby.

| NPC | Role | Held Prop | Special Menu Options |
|---|---|---|---|
| **Mikhail `'grold'`** | Bartender | Stainless cocktail shaker + draped forearm towel | Draft beer menu, **Wine List**, **Work a Pour Shift** (`0₾` entry), **Borjomi & Khachapuri** |
| **Igor** | Regular | `PILSNER • ბათუმი` beer bottle | **Arm-Wrestle Igor** (`25₾`, Medium) |
| **Alexey** | Booth Buddy | Adjarian khachapuri & shot glass mini-board | **Arm-Wrestle Alexey** (`15₾`, Easy), **Share Adjarian Khachapuri** (`-14%` Buzz, `-18%` Hangover) |
| **Lena** | Chacha Hostess | Sporty waitress outfit + shot tray (`npc_jukebox.glb`) | **Open cliamp Queue**, **Switch Jukebox Track**, serves bar-wide round shots |
| **Boris** | Bouncer | Matte-black security flashlight | **Salute Politely** (`-0.8★`, `+5 Rep`), **Slip Tip `30₾`** (`-2.5★`, stops chase), **Arm-Wrestle Boris** (`40₾`, Boss, clears `1.5★`), **Trash Talk** (`+2.1★`, `+15 Rep`) |

Standard NPC options (for everyone except Boris):
- **Friendly Chat & Toast:** `+12` Respect, `-0.25★`.
- **Buy NPC a Round (`20₾`):** `+30` Respect, `-1.2★`.
- **Trash Talk:** `+14` Respect, `+1.15★`.
- **Buy Round for the Entire Bar (`40₾`):** `+45` Respect, `-2.0★`, and triggers **bar-wide round party mode** — NPCs gather, toast, drink shot glasses, and dance under club dance lights with confetti (`party_fx.js`).

*(NPC chat menus display up to 6 options.)*

### Evening-to-Sunrise Cycle & Live Events (`atmosphere.js`)
A full `9`-minute loop (`5 × 108s` phases) smoothly shifts sky, fog, window tint, and lamp balance:
1. **Sunset** → 2. **Happy Hour (`-25%` drinks)** → 3. **Peak Night** → 4. **Afterparty** → 5. **Batumi Sunrise**.
- **Dinamo Batumi Match** (`80s` every `210s` after `35s` offset): live match scoreboard events and **`-15%` drink promo** (popups stay suppressed while menus or mini-games are open; discounted positive prices never drop below `1₾`).

### Batumi rain nights (`weather.js`)
Rain is a weather layer on top of the 5-phase cycle. It multiplies the current phase look; it does not add a sixth phase. Some nights stay dry. Intensity fades in and out (`0 → 1`) with no lighting pop.
- **Inside:** east windows show streaks and droplets. At most a faint window patter that never competes with live `cliamp`.
- **Boulevard:** falling rain in one pooled draw call, darker/glossier paving, a few puddles, slightly thicker fog. Rain never falls inside the bar or through its roof. Dry look returns when the shower ends.
- **Audio:** rain outside, fewer and quieter gulls. All rain audio respects mute (`M`).
- **NPCs:** Harry Johnson ducks in by the door (still talkable, does not block the doorway) and leaves when it clears. The stray dog shelters under the food-stand awning. Boris keeps his door post.
- **Benches:** wet benches give weaker relief (`-12%` Hangover) and a **Wet Bench** label/line.
- Toasts announce rain start and stop, following the existing popup suppression. **Restart** resets weather, wet materials, and outdoor NPC positions.
- Debug: `window.__pintaState().atmosphere.rainIntensity`; verify can force rain with `window.__pintaForceRain(true)` or `?rain=1`.

### Watch the Match on the Bar TV
During a live fixture or the short pre-kickoff window, walk to the **brick-wall TV** (east side of the pub, near x≈`3.4`) and press **`E`** — **Watch the Dinamo Match**.
- **Just Watch** — keep the score on the HUD badge; match drink promo still applies while the game is live.
- **Root** for **Dinamo Batumi** or the visiting side (optional). Your pick shows on the top HUD pill until full time.
- **Bet** **`5₾` / `10₾` / `20₾`** once per fixture on the side you rooted for (cash is deducted immediately; **win pays double** at the whistle, loss keeps the stake).
- Igor, Alexey, and other regulars drift toward the TV on kickoff and goals; Mikhail, Lena, and Boris glance from their stations.
- Finishing the broadcast while watching grants a small **Respect** tick. **Restart / WASTED / KO / BUSTED** refunds an open bet and clears the crowd.

---

## 5. Bar Stations, Seating & Batumi Boulevard

### Bar Stools & Bar-Top Dance
Walk up to the main bar and press `E` for **Bar • Order, Sit & Dance**.
- **Sit on Bar Stool:** take one of the four high chairs facing the taps. While seated you can order, drink (`F`), climb up to dance, or stand.
- **Climb on the Bar & Dance:** Valeko hops onto the counter and dances to the beat. `WASD` shuffles along the bar top. `E` hops down. Boris slowly gains Trouble if the dance goes on.
- Dancing auto-ends on crawl, pause, `WASTED`, `KO'D`, or `BUSTED`.

### TBC Bank ATM
A blue **TBC Bank** cash machine stands in the northwest corner, left of the bar. Press `E` to check the card balance or withdraw `20₾` / `50₾` / `100₾`. The card starts with `300₾` each night and resets on restart. Radar marks it with a cyan `₾`. If Mikhail's night tab is open and cash is short, the ATM quote reminds you to withdraw before settling.

### Booth #2 Tasting Flight Board
Walk up to Hero Booth #2 and press `E` for **Booth #2 • Flight, Alexey & Seats**. The table menu keeps flight drinks, Alexey, and sitting reachable even though the seat markers sit in the aisle.
- **Admire the Flight:** `+10` Respect (focuses camera on the pine flight board & coaster).
- **Sneak a Cheeky Sip:** Free `+8%` Buzz, `+12` Respect, **`+1.0★`** risk.
- **Order Your Own Flight (`32₾`):** Equips the 4-glass flight (`+16` Respect on order).
- **Talk to Alexey:** toast, share khachapuri, or arm-wrestle when he is nearby.
- **Sit:** Hero photo seat or side seat.

### Booth Seating (`booth_seating.js`)
Four clickable/interactable west-wall booth seats:
- `Booth #1` (back bench)
- `Hero Booth #2 (Photo Seat)` — switches to a dedicated photo-angle camera framing Valeko behind the tasting flight
- `Booth #2 (Side Seat)`
- `Booth #3` (back bench)

While seated, you can still sip (`F`/`Space`) and wave (`H`). Booth #2 uses `E` to reopen the table menu (flight, Alexey, Stand Up). Booth #1 and Booth #3 use `E` to open the table menu. Sitting auto-stands on pause, `WASTED`, `KO'D`, or `BUSTED`.

### Saving & Pinning Photos (`photo_save.js`)
Turn on Photo Mode (`P`, or **Photo Mode** in the pause menu), frame the shot, then press `Enter`, click **SAVE PHOTO**, or tap the shutter.
- **Save:** downloads the current 3D view as `pinta-bar-batumi-<date>-<shot>.png` at the game's render resolution. The HUD, menus, toasts, speech bubbles, and buttons are never in the picture.
- **Pin to booth wall:** after a save, press `T` or click **PIN TO BOOTH WALL** to hang that shot in Hero Booth #2. The wall holds `4` photos; a fifth replaces the oldest.
- Pinned photos last until you restart the night or reload the page. Nothing is uploaded, stored in the browser, or shown to other players.
- If a capture fails, a toast says so and you can try again. Leaving Photo Mode drops the pin offer; the downloaded file is unaffected.

### Booth #1 Regulars Table (`booth_tables.js`)
- **Order a Pint to the Table:** same draft and wine list prices as the bar, `+10` Respect (`+6` for Borjomi), Mikhail walks the pint over.
- **Read House Specials:** first read `+4` Respect.
- **Flip a Coaster / Slide a Coaster:** cycles stamped booth lines.
- **Read the Napkin Note:** first read `+6` Respect.
- **Settle In / Quiet Sit:** stay seated `18s` for `-8%` Buzz, `-10%` Hangover, `+8` Respect (once per night).
- **Lean In and Listen:** nearest NPC ambient line, `+3` Respect, `8s` cooldown.
- **Play Pub Nardi:** bets `10 / 15 / 20₾` vs Igor. Simplified long nardi, 5 checkers, no hitting. Win: `+bet` and Respect. Loss: `-bet`, `-2` Respect.
- **Leave a Tip:** `2₾` (`+4` Respect) or `5₾` (`+10` Respect).

### Booth #3 Door Table (`booth_tables.js`)
- **People-Watch the Door:** `+4` Respect. **Wave at Arrivals:** `+2` Respect. **Duck Down:** `-0.55★`, faster heat cooldown, brief hide from Boris while seated.
- **Leftover Pint:** sneak the last sip (`+8%` Buzz, `+6` Respect, `+1.0★`) or send it back (`+10` Respect, `-0.35★`).
- **Invite a Friend:** saves the spare seat and broadcasts a `booth_invite` if anyone is online.
- **Leave Your Drink on the Table:** park the held pint, walk the boulevard, then pick it up. If you return with `>= 2★`, Boris has cleared the glass.
- **Table Toast:** wave, pull nearby regulars over, `+3` Respect plus `+1` per guest.
- Shared booth actions: table service, listen, slide a coaster, tips, stand up.

### Batumi Boulevard (`z > 5.55`)
Accessible via the South Door (`-10%` Buzz and `-0.35★` on exit) or by waking up after `WASTED` / `KO'D`:
- Stone-paved seafront promenade with cream balustrade, exterior south facade, lamp posts, silhouette palms, and animated Black Sea water.
- Night landmarks: **Alphabet Tower** (glowing DNA helix & Georgian Mkhedruli strips), **Illuminated Ferris Wheel**, **Ali & Nino** kinetic waterfront sculpture, and distant skyline / Adjara ridge.
- Two seafront benches (`Breathe Sea Air (-Hangover)` and `Watch Batumi Seafront`): `-32%` Hangover, `-10%` Buzz, `-0.5★`. During Batumi rain the benches read **Wet Bench** and only cut `-12%` Hangover.
- **Expanded Promenade Street (`boulevard_street.js`):** Walk past the terrace to the **Alphabet Tower viewpoint**, **street food stand** (`Hot Khinkali (5 pcs)` `14₾`, `Batumi Shawarma` `16₾`, `Iced Borjomi` `6₾` — restores HP and cuts Buzz/Hangover/Stars), and a patrolling **stray dog** (pet or feed for `5₾`).
- Return door brings you straight back inside `ПИНТА БАР`.
- Indoor fog (`0.022`) smoothly clears to seafront haze (`0.0038`) outside.

---

## 6. Trouble Stars, Punching & Bouncer AI

- **Wanted level:** `0–5` Trouble Stars (`heat`). After `11s` without new trouble, heat cools passively at `-0.085 / s`.
- **`>= 2` Stars — Bouncer Alert:** Boris leaves patrol and chases at **`3.1 m/s`** (flashing alert overlay + blinking red/blue radar blip).
- **`>= 4` Stars — Full Rage:** Boris speeds up to **`4.15 m/s`**.
- **Caught (`<= 0.92 m`):** Triggers **`BUSTED`** end screen.

### Direct Punch Reactions (`G`)
| Target | Trouble Δ | Respect Δ | Hit Range | Extra Effect |
|---|---:|---:|---:|---|
| **Boris** | `+3.0★` | `-25` | `2.00 m` | Enraged chase / heavy counter-fighter |
| **Mikhail `'grold'`** | `+2.5★` | `-30` | `2.55 m` | Calls Boris; throws coasters/towels behind bar |
| **Lena** | `+1.5★` | `-20` | `1.95 m` | Skips jukebox track (syncs in MP); flees & records |
| **Alexey** | `+1.25★` | `-15` | `1.95 m` | Knockback & angry reaction |
| **Igor** | `+1.25★` | `-12` | `1.95 m` | Knockback & angry reaction |

---

## 7. Brawl Combat, Dodge/Block & Bystanders (`brawl.js`)

- **Player HP:** `100` max. Regenerates at **`4.5 HP / s`** after `8.0s` calm out of combat. `Borjomi & Khachapuri` heals `+35 HP`.
- **Dodge (`V` tap while moving):** `0.30s` dash at `7.4 m/s` with full invulnerability frames (`0.65s` cooldown).
- **Block (`V` hold):** Cuts incoming damage by **`75%`** (`0.55×` movement speed).
- **Telegraphs:** All enemy attacks wind up for `0.55s` with a ground telegraph ring before landing.

| Fighter | Damage | Cooldown | Style |
|---|---:|---:|---|
| **Boris** | `24` | `1.65s` | Heavy melee chase (`3.05 m/s`) |
| **Igor** | `14` | `2.15s` | Melee chase (`2.15 m/s`) |
| **Alexey** | `10` | `2.55s` | Reluctant melee (`1.95 m/s`) |
| **Mikhail `'grold'`** | `10` | `2.65s` | Stays behind bar throwing alternating rubber **coasters** and rolled **towels** (`8.5 m` range) |

- **Bystander recording:** Nearby uninvolved NPCs (and Lena `npc_jukebox` if hit) scatter to a safe `3.4 m` viewing distance, swap their held prop for a glowing **`REC ●` smartphone**, and cheer viral commentary.
- **Zero HP (`KO'D`):** Slow-mo ragdoll drop → wake up on Batumi Boulevard (`+45%` Hangover) or restart.

---

## 8. Bar Mini-Games

Mini-games support keyboard, mouse, and touch (`Esc` cancels/forfeits). Darts, Beer Pong, Arm-Wrestle, and Pour Shift also scale wobble or timing pressure with your current **Buzz** level.

| Mini-Game | Location / Trigger | Bets | Rules & Payout |
|---|---|---|---|
| **Darts** | South wall dartboard | `10 / 20 / 40₾` | 3 darts, swaying crosshair (+ double-vision buzz wobble). Targets: **`60+`** (`10₾`), **`75+`** (`20₾`), **`90+`** (`40₾`). Win: `+bet`, `8 + round(bet/5) + (5 if bull)` Respect. Loss: `-bet`, `-2` Respect. |
| **Beer Pong** | South-East corner table | `10 / 20 / 40₾` | 6 red cups (3-2-1 triangle), 4 balls. Lock aim then power (`Space`/Click). `2` cups: `+bet`, `+10` Respect. **`3+` cups: `+1.5× bet`**, `+18` Respect. `<2`: `-bet`, `-2` Respect. |
| **Arm-Wrestle** | Alexey / Igor / Boris menus | `15 / 25 / 40₾` | Mash `Space`/Click rapidly. **Easy (Alexey):** `+15₾`, `+10 Rep` (`-2` loss). **Medium (Igor):** `+25₾`, `+16 Rep` (`-2` loss). **Boss (Boris):** `+40₾`, `+28 Rep` (`+2` loss) + clears **`1.5` Trouble Stars**. |
| **Pour Shift** | Mikhail `'grold'` menu | **`0₾` entry** | Pour 3 orders (`Пинта Тёмное`, `Amber Ale`, `Hazy Wheat`). Hold `Space`/Mouse and release inside the **`82–90%` gold zone**. Anti-softlock minimum **`+6₾`** and `+3` Respect (up to `~45₾` for 3/3 perfect). |
| **Pub Nardi** | Booth #1 table menu | `10 / 15 / 20₾` | 5 checkers, no hitting, first to bear off. Click a checker then a point, or `Space` to roll / auto-move. Win: `+bet`, `8 + round(bet/5)` Respect. Loss: `-bet`, `-2` Respect. |
| **Karaoke Mic Night** | Jukebox corner mic stand (`karaoke.js`) | **`0₾` entry** | Rhythm notes across 4 songs (falls back to `104 BPM` on live `cliamp`, beat-driven). `PERFECT` (`0.11s`), `GOOD` (`0.24s`), `MISS` (`0.44s`); streaks pay tips & Respect, bad sets toss napkins. |
| **Georgian Supra (Tamada)** | West booths (`supra.js`) | `45₾` | Spawns tabletop khinkali, khachapuri, wine jug & chacha shots; NPCs gather around. 4 toasts with sweet-spot rhythm bar (`0.38–0.62`). Tiered payouts: **Grand Tamada** (`70 Rep / 65₾ / -1.5★`), **Beloved Tamada** (`48 / 40₾ / -1.0★`), **Table Host** (`28 / 20₾ / -0.5★`), **Quiet Toast** (`14 / 8₾ / -0.2★`). |

---

## 9. Jukebox, Live `cliamp` Audio & Media Screens

- **4 soundtrack modes:**
  0. `Live cliamp` — live PipeWire MP3 stream from local host `cliamp` (`/api/cliamp/stream`).
  1. `Warm Bar Jazz` (`92 BPM` procedural synth)
  2. `Synth Pub` (`114 BPM` procedural synth)
  3. `Classic Rock Bass` (`122 BPM` procedural synth)
- **Jukebox controls:** Pick any track or Pause/Resume bar music. Switching grants `+4` Respect (and syncs in multiplayer).
- **`cliamp` Remote Queue Deck** (from Jukebox or Lena): Play/Pause, Next, Previous, Toggle Shuffle, and browse/jump directly to any song in the live queue (up to 100 entries; local file paths & provider tokens stripped by `cliamp-stream.mjs`).
- **Procedural SFX (`audio.js`) & Spatial Audio (`spatial_audio.js`):** UI tick, surface-aware wood/stone footsteps (scaled by buzz/sprint), cash ding, glass clink, beer pour, gulp, burp, cheers, bouncer alert, punch swing/hit, pitch-varied NPC oof, WASTED/BUSTED drop, stereo-panned jukebox & TV murmur, monotonic doorway Black Sea + gull ambience crossfade outdoors (strictly `0` hiss indoors), and Batumi rain (outdoor rain bed, quieter gulls, faint indoor window patter).
- **Live Media Screens (`media_screens.js`):** Replaces the bar TV screen and adds a hanging **Jukebox Now Playing marquee** featuring a spinning vinyl disc with tonearm, album artwork (`/api/cliamp/art`), track/artist/album metadata, live clock, and scrolling Batumi ticker (accent color adapts to live/paused/local/offline state).

---

## 10. HUD & Circular Radar

- **Top-left:** Dynamic zone badge (`MAIN BAR`, `WEST BOOTHS`, `JUKEBOX CORNER`, `BOULEVARD DOOR`, `BATUMI BOULEVARD`), active track badge, and multiplayer pill (click to change nickname, max 18 chars, saved in `localStorage` as `pinta_mp_name`).
- **Top-right stats panel:** Cash (`₾`), conditional **TAB** row (shown when Mikhail's night tab is `> 0₾`), HP bar, 5 Trouble Stars (flashing during chase), Respect, Buzz meter, conditional Hangover meter (shown when `> 0%`), and Held Drink card (live liquid fill + remaining sips).
- **Bottom-left camera-up radar:** Room & walls, Batumi Boulevard terrace/benches/Black Sea, east twilight windows, furniture/colliders, beer tap (`🍺`), flight dot, jukebox (`♪`), dartboard & beer pong icons, NPC blips (Boris blinks red/blue during chase), remote player diamonds, directional player arrow, and North compass badge (`N`).
- **Bottom-center:** Up to 3 stacked toasts, clickable contextual `[E]` interact prompt, and controls legend.
- **World-space overlays:** Floating speech bubbles (clamped clear of the top-right stats panel), drunk/hangover CSS distortion layers, bouncer alert flash border, and weighted boot **loading bar overlay** (`loading.js`).

### Saved Progress, Cosmetics & VIP Leaderboard (`progression.js`, `cosmetics.js`)
The VIP panel kicker still reads **PERSISTENT BAR TAB**, which means saved career progress — not Mikhail's night tab. Click the **VIP pill** to view saved progress (`localStorage` key `pinta_bar_progression_v1`, including `unpaidTab` when a night tab is still open), mini-game high scores, leaderboard (merged with `/api/mp/leaderboard`), and cosmetic wardrobe (attached to Valeko's `Head` bone / held glasses):
- **Batumi Sunglasses (`Shades`):** Unlock free at `30` Respect, or buy early for `35₾`.
- **Georgian Papakha (`Papakha`):** Unlock free at `80` Respect, or buy early for `75₾`.
- **Golden Pint Mug (`Gold Mug`):** Unlock free at `140` Respect, or buy early for `120₾`.

---

## 11. Multiplayer (`multiplayer.js` + `multiplayer-server.mjs`)

- **Server:** Zero-dependency Node WebSocket server on `127.0.0.1:5175` (proxied by Vite at `/api/mp` and `/api/mp/health`, launched automatically by `start.sh`).
- **Capacity & throttling:** Up to **`24` concurrent clients**, `~12 Hz` position/yaw/anim/buzz/sitting/outside updates, rate limit `30 msg/window`, max frame `4 KB`, exponential reconnect backoff (`2s–15s`).
- **Synced events & social (`mp_social.js`):** `join`/`leave` toasts, `wave`, `drink` clinks, `punch` bursts & swing SFX, `bubble` speech bubbles, `jukebox` track changes, **quick emotes** (`B`: `Gaumarjos!`, `Dance`, `Toast`, `Cheers!`), **`round_party` sync**, `booth_invite`, and **PvP duels** (`darts`, `beer_pong`, `arm_wrestling`, bets `5–100₾`, server-checked score bounds, client-applied payouts, and disconnect cancellation).
- **Leaderboard HTTP endpoint:** `GET/POST /api/mp/leaderboard` (sanitized, bounded top entries).
- **Graceful solo fallback:** If the WebSocket server is offline, the HUD pill reads `SOLO • <name>` and the game runs normally.

---

## 12. Phases & Read-Only Debug Hooks

- **Phases:** `title` → `playing` ↔ `menu` / `paused` → `wasting` (`1.65s` ragdoll collapse) → `wasted` (`WASTED` or `KO'D`) or `busted`.
- **Read-only inspection hooks** (`game/src/main.js`, used by `npm run verify`):
  - `window.__pintaState()` — phase, cash, respect, buzz, hangover, `hp`/`maxHp`/`blocking`/`dodging`/`activeFighters`, `seated`/`seatedId`/`mpPlayers`, outside, heat, stars, pintsOrdered, legendReached, bouncerChasing, `photoMode`/`photoSave`, track, heldDrink, playerPos/Yaw, cameraYaw, activePrompt, bouncerPos, NPC coordinates, `atmosphere.rainIntensity`, read-only `barTab` (`balance`, `creditLimit`, `remainingCredit`, `unpaid`, `slippedOut`, `payOnTab`).
  - `window.__pintaForceRain(on)` — verify/debug override that forces rain on or off.
  - `window.__pintaInfo` — GLB fallback flags, `playerHasSocket`, heights, animation clip lists, and `getRenderStats()` (`calls`, `triangles`, `geometries`, `textures`).
