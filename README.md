# Panda Dashboard

A wall-tablet dashboard for the house, built on Home Assistant. The house is drawn as a
cross-section — roof panels, three floors of rooms, battery and grid on one side, heat pump
and the EV on the other — with live energy flowing between them. Rooms are tinted by how far
they sit from the 22° comfort target, so heating balance is visible at a glance.

![Home view](docs/home.png)

No build step, no framework, no dependencies: plain HTML, CSS and JavaScript talking to
Home Assistant over its WebSocket API.

## Views

| View | What's on it |
|---|---|
| **Home** | House cross-section with room temperature, humidity, presence, lights, AC and TV; weather drawn over the roof, with today's solar and what's expected; live solar, battery, grid, heat pump and EV flows; battery card; today's kWh and £; front door camera with recent rings; heat pump COP; alerts; buttons for all lights, all AC and the PC; cards open the page with more about them |
| **Week** | Monday–Sunday timetable (shown when `week` is in config.js): work blocks from per-day start times kept in Home Assistant helpers, inside the flexible-hours window; routine blocks from config; events from every Home Assistant calendar, with anything that overlaps work ringed; this week with previous/next; a day-by-day agenda on phones |
| **Rooms** | Floor plan switching between lights/presence (tap a room to switch its lights), temperatures, and the robot vacuum (where it is, rooms being cleaned, live Dreame map, pick rooms; how to clean: vacuum/mop/both, deep clean, CleanGenius, suction, mop wetness, route, passes, more settings); heating balance; 24 h room temperatures; AC: mode, target temperature, room temperature, and on tap fan speed, swing (up/down and left/right), preset, humidity in dry mode and the unit's own switches and selects (display, beeper, vane…) |
| **Energy** | Power through the day with the cheap window shaded and the solar forecast; what the panels should make by tonight and tomorrow; battery charge; 30 days of grid import/export and solar vs use; hot water tank (temperature, heat pump mode and power, 24 h chart); battery plan for the peak hours after the next cheap window; regional grid carbon intensity with the greenest 3 hours |
| **Car** | Car drawing with doors, tyres, charge and climate; charge-now gauge and tonight's plan; spare-solar hint; recent charging sessions with cost and p/mile; 30 days of charging; lifetime and yearly charging totals with cost from the Energy Tracker's tariff history |
| **Devices** | What each smart plug and appliance used and cost today, this week, month, year and in its lifetime, with history charts; dishwasher with programme picker; washing machine (start/pause/stop, temperature, spin, rinses); tumble dryer (checks for water tank, filter and errors, start/pause/stop, programme, energy and cost); SigenStor hardware; health of Home Assistant and a Synology NAS; sensor batteries; solar strings (roof vs ground mount, daily and monthly bars, averages, per kWp) |

## Run it

### Option 1 — Home Assistant add-on (recommended)

This repo is a Home Assistant add-on repository. Installed as an add-on, the dashboard gets its
own sidebar entry, sits behind your HA login, and updates from GitHub.

1. **Settings → Add-ons → Add-on Store → ⋮ → Repositories**, add
   `https://github.com/Suchabadpanda/Panda-Dashboard`.
2. Close the dialog, refresh, and open **Panda Dashboard** in the store. Click **Install**
   (the first build takes a minute or two).
3. Turn on **Start on boot**, **Show in sidebar** and **Auto update**, then **Start**.
4. Open **Panda Dashboard** from the sidebar.

**Updates:** push to `main`. The *Release add-on* GitHub Action bumps the version in
`panda_dashboard/config.yaml` and adds a changelog line. HA picks it up on its next store check
(or **Add-on Store → ⋮ → Check for updates**) and installs it if Auto update is on. Put
`[release]` in a commit message to skip the bump.

### Option 2 — demo

Open `panda_dashboard/www/index.html?demo`, or run `python3 tools/build_preview.py` for a single-file
`dist/preview.html`. Demo mode uses a snapshot of the real house taken on 18 Oct 2026
(states, today's power curves, 30 days of daily energy, 24 h of room temperatures). Light toggles
and the vacuum settings work locally in the demo.

### Kiosk tablet

Add `?kiosk` to keep the screen awake (Screen Wake Lock API, needs HTTPS or localhost on some
browsers). On an iPad, *Add to Home Screen* gives a full-screen app.

## Configure

The repo ships an **example** config, [`panda_dashboard/www/js/config.js`](panda_dashboard/www/js/config.js),
that matches the demo snapshot. Your own settings — rooms per floor, entity IDs, names, tariffs —
go in a separate `config.js` that never enters git, in the add-on's config folder:
`\\homeassistant.local\app_configs\<id>_panda_dashboard\` (Samba share add-on 12.10+; older versions call
it `addon_configs`).

Start from a copy of the example file and edit it. It loads after the example and replaces it,
so add-on updates never touch your settings. Reload the dashboard after changing it.

**Tariffs.** With the add-on, edit them in HA under **Settings → Add-ons → Panda Dashboard →
Configuration**. Each row applies from its `from` date until the next row, so add a row when your
rates change each year rather than overwriting the old one — past months keep their old prices.
Rates are £/kWh including VAT (7.6p = `0.076`). These override the tariffs in `config.js`; outside
the add-on, edit `config.js` instead. The Settings dialog (status pill) shows which rates are in use.

**Look.** Settings → Theme and Colours: light/dark/match device, seven colour palettes and an
optional own accent colour, kept per screen. `theme: { mode, palette, accent }` in `config.js` sets
the default for screens nobody has changed.

**Sign conventions** (Sigenergy integration): battery power is positive when charging, grid power
positive when importing.

## Costs and payback

Monthly costs, bills and payback live in the separate
[Energy Tracker](https://github.com/Suchabadpanda/ha-energy-tracker) add-on. The dashboard prices
today, the car's charging and each appliance hour by hour, with the tracker's tariffs when it's
installed, so rates are entered once.

`tools/ha_energy_export.py` writes a monthly CSV from Home Assistant's statistics with time-of-use
pricing, for an Excel sheet or other tools:

```bash
pip install websocket-client
HA_TOKEN=... python3 tools/ha_energy_export.py --out energy_monthly.csv
```

## Project layout

```
repository.yaml           marks the repo as an HA add-on repository
panda_dashboard/           the add-on: config.yaml, Dockerfile, nginx.conf, docs, icon
panda_dashboard/www/       the dashboard itself
  index.html              page shell + settings dialog
  css/app.css             all styles; light/dark tokens at the top
  js/config.js            example settings: rooms, entities, tariffs
  js/ha.js                WebSocket client, auth, state store
  js/data.js              history from long-term statistics, refreshed every 5 min
  js/tariff.js            time-of-use pricing
  js/charts.js            small SVG line/bar charts with tooltips
  js/demo.js              demo snapshot of the real house
  js/views/*.js           Home, Week, Rooms (+ plan.js floor plan), Energy, Car, Devices
  js/*.js                 features: doorbell, vacuum, dishwasher, washer, dryer, appliances, heat pump, solar forecast, health, sky, Energy Tracker
  vendor/                 Barlow fonts and hls.js (doorbell fallback), so nothing loads from a CDN
.github/workflows/        bumps the add-on version on each change
tools/                monthly CSV exporter, preview bundler
tray/                 Panda Tray, the Windows tray app
```

## Ideas for next

- Room-level heat-pump runtime vs outside temperature, to judge the radiator balancing
- Sigenergy EVAC charger and the 12 kW inverter's extra MPPTs once installed (list them in `energy.strings`)
- Octopus/EDF tariff comparison using the same hourly import data
