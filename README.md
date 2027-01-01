# PES SHRS: ambulance dispatch prototype

A browser demo of the dispatch flow proposed in our South India EMS review, for the PES University IRF project. It covers a call from request to hospital handover for a small fleet within 5 km of PES University Hospital, Electronic City.

Roads are real (OpenStreetMap). Vehicles, people, traffic and vitals are simulated. Nothing contacts 108 or 112. During a call the 3D map loads streets and buildings from OpenFreeMap.

## Run

```
npm install
npm run dev
```

It works offline once installed, except the 3D map: without internet the built-in 2D map is shown instead. The app starts with every ambulance parked; only vehicles on a call, or driving back from one, move. State is kept in the browser; **Reset demo** starts again.

## Accounts

There are no passwords. You can switch at any time from the bar at the top. The dark bar at the bottom controls the simulation: pause, speed, traffic and reset.

| ID | Role |
| --- | --- |
| PES-ADM-01 | Control room |
| PES-PAT-101 | Caller |
| PES-DRV-01 | Driver of PES-ALS-01 |
| PES-PRM-01 | Paramedic on PES-ALS-01 |
| PES-DOC-01 | Emergency department |
| PES-PRT-01 | Partner fleet |

## Showing it to an audience

Run `npm run showcase` and open the **Local** address it prints. This builds the app and lets phones on the same Wi-Fi reach it.

1. Press **Start the guided demo** on the sign-in page. It plays one call from request to handover in about two minutes, then opens the parking and comparison pages. **Pause** and **Next** are on the bar.
2. In **Control room**, open **Phones** and press **Accept phones**. People scan the QR code and request an ambulance; the calls appear in **Live**.
3. In **Live**, open **Simulate a crash** for six patients at once.
4. Open **Caller** and switch to Kannada or Hindi.

Before the day, try the phones on the venue's network. Windows may ask to allow Node.js through the firewall, and many college networks block phones from reaching laptops. A mobile hotspot avoids that. Everything except **Phones** works without a network.

Anyone with the QR link can send a request while **Accept phones** is on. The link changes each time the server starts. Ask people not to enter real medical details.

## How dispatch works

1. PES does not take infants under 12 months, active labour or ventilator patients (the exclusions in our North India review), or any pickup outside the radius. The form says so as soon as a box is ticked, and the caller is told which number to phone.
2. Vehicles are ruled out if they are busy, broken down, in maintenance, without GPS, or without a driver and an on-duty paramedic.
3. The rest are scored on arrival time, distance and traffic delay. The lowest score that meets the target time goes (8, 12 or 20 minutes by priority). If none can, the quickest still goes and the caller is told to phone 108 or 112 as well. Calls go to 108/112 when no ambulance is free.
4. In rush hour or late at night, a bike responder goes too if it would get there first.
5. If the vehicle breaks down, or traffic puts it more than 5 minutes behind and another is quicker, it is replaced.

T0 to T5 are written when each event happens in the simulation. None are typed in or generated.

In a simulated crash, free ambulances are used in order of urgency.

## What the comparison shows

**Compare** runs the same 500 simulated calls with the ambulances in different places. In rush hour with 2 calls an hour, over four sets of calls:

| Setup | Average arrival | On target |
| --- | --- | --- |
| All wait at the hospital | 17.5 to 18.0 min | 22 to 29% |
| Spread out, as in the demo | 13.9 to 14.3 min | 43 to 48% |
| In the suggested places | 12.8 to 13.6 min | 51 to 53% |

The gain comes from where the ambulances wait. The scoring formula did no better than sending the first to arrive. These figures depend on the assumptions below and on those listed on the page, so quote them as simulation results.

**Parking** chooses among the named landmarks only, and does not know whether an ambulance may park there.

## Assumptions to replace

- Road speeds and traffic slowdowns (`src/map/network.ts`) are estimates.
- Hotspots (`src/data/places.ts`) are placeholders picked from the road layout, not crash records.
- Time with the patient, handover time, the mix of priorities and the spread of calls in **Compare** (`src/sim/study.ts`) are assumed. If nobody presses the crew's buttons, a call moves on by itself after the same assumed times: 12 minutes with the patient and 10 at the hospital (`src/sim/dispatch.ts`).
- The Kannada and Hindi (`src/i18n.ts`) need checking by a native speaker.
- Crew boarding times (`src/data/seed.ts`) are made up, as are all people and vehicles.

## Code

| Path | What it does |
| --- | --- |
| `src/sim/` | Dispatch rules, state changes, log. No React; covered by tests |
| `src/sim/coverage.ts`, `src/sim/study.ts` | Waiting places and the comparison |
| `src/phone/`, `server/relay.ts` | Phones joining over Wi-Fi |
| `src/map/network.ts` | Road graph and route search |
| `src/pages/`, `src/components/` | Screens |
| `scripts/build-network.mjs` | Rebuilds the road data from OpenStreetMap (`npm run map`) |

`npm test` runs the tests, `npm run build` the production build.

3D map tiles by [OpenFreeMap](https://openfreemap.org), drawn with MapLibre; the ambulance model is drawn with three.js. Traffic colours on the 3D route come from the app's assumed speeds, not live traffic. Map data © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright).
