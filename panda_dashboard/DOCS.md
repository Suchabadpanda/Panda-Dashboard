# Panda Dashboard

Opens from the **Panda Dashboard** entry in the sidebar. It signs in with your
Home Assistant session, so there is nothing to configure.

## Tariff

**With the Energy Tracker add-on installed** (0.61.0 or later is best), its tariffs are used and
there is nothing to enter here: every period with its rates, whatever their number or times, the
standing charge, export, rate changes still to come, and extra cheap half hours as they were
charged. Change rates in the tracker (Settings, Tariff rates) and the dashboard follows within 15
minutes. The tracker is found through the Supervisor, so an administrator has to open the
dashboard; it then copies the rates into this add-on's Configuration, for other users and Panda
Tray. Whatever is entered there is replaced. Half-hourly tariffs (Agile and the like) aren't used
from the tracker. `tracker: false` in `config.js` keeps the two apart.

**Without it**, set your electricity rates on the **Configuration** tab. Each row applies from its `from`
date until the next row; add a new row when rates change rather than editing the old one,
so earlier months keep the prices you actually paid. Rates are £ per kWh including VAT
(7.6p is `0.076`), the standing charge is £ per day, and the cheap window is in whole hours
(`off_peak_start: 0`, `off_peak_end: 6` means midnight to 06:00). Save, then reload the dashboard.

Optional `gas_rate` (£ per kWh including VAT) and `boiler_efficiency` (0.9 = 90%) turn on the
gas breakeven bar on Home's heat pump COP card. Both can also be set from the dashboard's
Settings, under the electricity tariff.

Home's heat pump COP card comes from the Energy Tracker add-on. Once the tracker has a heat
meter (its `heat_meter_*` options), its figures are measured from then on and calibrated by
the meter before it, and the card's tooltip says so. The heat pump card shows the water flow rate under
its note while it runs, from `heatPump.flowRate` (default `sensor.heat_pump_flow_rate`).
It also shows the primary water pressure from `heatPump.pressure` (default
`sensor.heat_pump_water_pressure`, in bar). It turns amber and adds an Attention item below
`pressureLow` (1.0 bar) or above `pressureHigh` (2.5 bar), and red below `pressureCritical` (0.7 bar).
The heat pump card shows the outdoor temperature under the tank from `heatPump.outdoorTemp`
(default `sensor.heat_pump_outdoor_temperature`, the heat pump's own reading). The COP card
shows how far each COP is above (green) or below (amber) what's expected, from Home Assistant, with the expected figures in the tooltip: Heating, Hot water, Today, Yesterday and This month from the `expected`, `expected_heating` and
`expected_hot_water` attributes of `heatPump.copToday`, `copYesterday` and `copMonth`
(defaults `sensor.heat_pump_cop_today`, `_yesterday`, `_this_month`). Each is left out when
Home Assistant doesn't have it.

The Energy page's **Heat pump cycling** card counts runs from the compressor's on/off history
when Home Assistant has `heatPump.compressor` (default `binary_sensor.heat_pump_compressor`;
`false` turns it off), so run and rest lengths are to the second. Without it, runs are estimated
from 5-minute averages of `heatPump.power`. `heatPump.cyclesPower` (W or kW) draws the card's
power trace from another sensor, such as the heat pump's own reading when `power` is a shared
circuit. The card says underneath which method it used.

**Short cycles** counts runs of `heatPump.shortRun` minutes or less (default 20) that the
compressor restarts within `heatPump.shortRest` minutes (default 15). A short run followed by a
long rest, such as the end of a hot water reheat, isn't counted. Nor is one where the hot water
(`heatPump.waterHeater`) started or finished around the stop: the compressor stopped to change over
between the tank and the heating. The figure's tooltip says how many were left out. Three or more
turn the figure amber.

If the Energy Tracker add-on has recorded extra income for today (Axle events and the like), Home's
**Today** card shows what the day has cost, or earned, after that income (admins only — the tracker is found through
the Supervisor).

## Your settings

Copy `config.js` (your rooms, entities and tariffs) into this add-on's config folder:

- Samba: `\\homeassistant.local\app_configs\<id>_panda_dashboard\` (called `addon_configs`
  before Samba share 12.10; if the name doesn't resolve, use the IP address instead)
- SSH: `/addon_configs/<id>_panda_dashboard/`

Without it the dashboard uses the example settings, which match the demo snapshot.
Updates never overwrite files in this folder.

## Doorbell: recent rings

The front door card sits at the top right of the house on Home: the latest picture, the last ring
and the battery. Tap it for a window with the full picture, the mode, live view, a new picture and
the last few rings. The rings show when Home Assistant saves a picture on each one.
Add this automation (Settings → Automations → ⋮ → Edit in YAML). The card reads the
`doorbell` media folder unless `doorbell.snapshots` in config.js names another (false turns it off):

```yaml
alias: Doorbell ring pictures (Panda Dashboard)
mode: queued
triggers:
  - trigger: state
    entity_id: binary_sensor.doorbell_ringing
    to: "on"
actions:
  # Eufy sends the ring's thumbnail about a minute after the ring (63 s measured)
  - wait_for_trigger:
      - trigger: state
        entity_id: image.doorbell_event_image
    timeout: "00:02:30"
    continue_on_timeout: false
  - delay: "00:00:02"
  - action: image.snapshot
    target:
      entity_id: image.doorbell_event_image
    data:
      filename: "/media/doorbell/ring_{{ now().strftime('%Y%m%d_%H%M%S') }}.jpg"
```

Pictures stay in `/media/doorbell` (Media → My media) until you delete them; each is small.
On the card, the × in a picture's corner deletes it from that folder (asks first; people who
can control the dashboard only).

## Reading Home

Home keeps words to a minimum: icons stand for labels, bars for amounts and colour for how things
are. Hover over a card for its figures in words, or tap it for the page with more.

- **Attention:** what's wrong, then whose it is. Tap one for the whole message.
- **Today:** solar, house, bought from the grid, sold to it. The bought bar is split by rate, with
  the rates and shares under it. Money out is −, money in is +. Standing charge is included.
- **Cheap slots:** the next 24 hours as a strip. Solid: planned slots; faint: the usual cheap hours;
  line: midnight. A star marks a slot outside the usual hours.
- **Heat pump COP:** radiator for heating, tap for hot water. The rings on the scale are today and this month.
- **Heat pump:** tank and outside temperature, electricity today, water pressure, and flow while it runs.
- **Battery** and **Grid:** the arrow points into the house or out of it. The grid connection is only
  mentioned when it isn't on grid.

## Battery power

While the battery is discharging, Home and Energy show what reaches the house: the inverter's
output (`energy.inverterPower`; without it, found from `energy.batteryPower`'s name,
`…_battery_power` → `…_active_power`), shared with the solar when there is any. The battery
itself gives up 0.1–0.25 kW more, which the inverter uses. The battery card's times and the Power
today chart use the battery's own figure (`energy.batteryPower`).

Home's **Battery** card only adds a line when there's something to say:

- **Empty at 21:37** (amber): it runs out before the next off-peak period.
- **Full at 04:22**: while it charges.

No line while discharging means it lasts to off-peak, or it's off-peak now. On the bar, the solid part and the
% on it are what will be left by then, and the moving part goes before it.

The Sigen's charge stops falling at about 0.1%, while the battery goes on supplying the house for a
while. Two figures in `energy` make up for that and for the battery giving a little less than its
rated size: `usableKwh`, what it gives from 100% down to 0%, and `belowZeroKwh`, what it still gives
after that (only with a discharge cut-off of 0%). With them the card can say 0.1% with 0.4 kWh left.
Once more than that has been used and it's still going, the card says **Nearly empty** instead of a
time. To measure them, compare the battery's power with its charge over a few evenings when it runs
right down. They're used on Home and Energy; **Battery plan** keeps to the rated size and its reserve.

Extra cheap slots from the schedule sensor count as off-peak. It goes by the power being used right
now, so it moves as things are switched on and off; **Battery plan** on Energy uses the house's usual
pattern instead. Hover over the card for the figures in full.

## Battery plan and grid carbon

On Energy, **Battery plan** works out how far the battery needs charging in the next cheap window
to carry the house through the peak hours after it, from the last 7 days' use (car charging left
out) and the solar forecast below, or the weather entity's hourly cloud forecast without one. It's advice only; it doesn't change the
battery's settings. `energy.batteryReserve` (%) is what it keeps back (default 5).

With the Energy Tracker add-on, the plan allows for how cold it will be: the tracker's "extra use per
°C colder" for the heat pump, times how much colder (or milder) the day's forecast is than the last 7
days were. The card says so when it makes 1 kWh or more of difference. The tracker is found through
the Supervisor, so other users who aren't administrators see the plan without it.

From nine hours before the cheap window until it ends, Home's Attention says so when even a full
battery is likely to run out, if that means buying £1 or more at the day rate. `energy.shortAlert`
changes the amount; `false` turns it off.

**Grid carbon** needs `carbon: { postcode: 'SW1A' }` (the first half of your postcode). It
fetches the regional forecast from the GB Carbon Intensity API (api.carbonintensity.org.uk);
only the postcode district is sent.

## Drift watch

With the Energy Tracker add-on 0.63.0 or later, anything its drift watch finds (heat pump use or COP,
always-on load, a room, water pressure, the battery) is listed in Home's Attention.

## Solar forecast

Home's roof shows today's solar so far beside the total expected for the day, with a bar (after dark,
tomorrow's estimate). Energy shows a dashed line on **Power today**, and the kWh expected by tonight
and tomorrow. In `config.js`, one entry per string:

```js
solarForecast: {
  strings: [
    // energy: the string's lifetime kWh counter. tilt: degrees from flat.
    // azimuth: the way it faces, 0 south, -90 east, 90 west
    { name: 'Roof', energy: 'sensor.…', kwp: 4.7, tilt: 35, azimuth: -90 },
  ],
  // lat, lon: default is Home Assistant's home
},
```

The sunlight comes from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, free for home use, no
account). Your home's position is sent to it, rounded to about 1 km; leave `solarForecast` out and
nothing is sent. What each string makes of that sunlight is learned from its own last 28 days, hour
by hour, so shade and a tilt that's a little out are allowed for. On dull winter days expect it to
be out by a third or so either way.

**String check**, under Solar strings, More figures on Devices, sets what each string made each day against the
sunlight that fell on it. The forecast can't point out a loss, as it learns from the last 28 days and
gets used to it.

- **Sudden:** the last 5 days with enough sun against the weeks before. It trips when a string is 30%
  down and also worse than any 5 days in a row of those weeks, as shade alone moves it about.
- **Slow:** the last 4 weeks against the same weeks last year, once there are readings from then. 10%
  down suggests dirt or grown shade. That year's sunlight comes from Open-Meteo's past forecasts.
- Either one is also listed in Home's Attention. All strings down together is said as that.
- When panels are added or moved, change the string's `kwp` and give it `since: '2027-02-01'`, the day
  it changed, so days before aren't compared. `solarForecast.check: false` turns the check off.

## Home: shortcuts and cards

`shortcuts` in `config.js` are small buttons in the house:

- toggles for the whole house (such as all AC) sit at the right foot of the roof, just above the rooms
- other whole-house ones (such as all lights off) sit at the left
- `press` ones (lock or mute the PC) go on the tile of the room that has `pc`. Its wake and shutdown are that room's power button already, so they aren't repeated.
- `room: 'Office'` on any of them puts it on that room's tile instead

The robot vacuum's status is on the tile with the washing machine; `vacuum.room` moves it. The solar
figure and the battery, grid, heat pump and car cards open the page with more about them, at the right
panel. Animations stop on devices set to reduce motion.

## Smart plugs and appliances

The first panel on Devices has a tile for each plug and appliance: its power now, its switch, and what
it cost and used, with a small chart. Pick **Today, Week** (from Monday), **Month, Year** or **Lifetime**
at the top; the choice is kept on that screen. Above the tiles are the total and a bar of each one's
share of the electricity. A tile lights up while its device is drawing 5 W or more. **History**, or a tap
on a tile, opens charts by the hour, day or month in kWh or £.

```js
devices: {
  plugs: [
    { name: 'Computer', icon: 'pc', switch: 'switch.…', power: 'sensor.…', total: 'sensor.…' },
  ],
  appliances: [   // report their own electricity but aren't on a plug
    { name: 'Washing machine', icon: 'washer', energy: 'sensor.washing_machine_energy' },
  ],
}
```

- `icon` is optional: without it, one is picked from the name (computer, TV, vacuum, dryer, washing
  machine, dishwasher), or a plug.
- The kWh come from one counter: `energy`, else `total`, `month` or `today`. It has to have
  long-term statistics in Home Assistant, and figures start when those do. Counters that go back to
  zero each day or month are fine. If one misbehaves, set `energy` to another.
- **Lifetime** is the device's own running total (`lifetime`, else `total`, else `energy`), so it
  includes use from before Home Assistant knew it. That part has no dates, so it isn't priced, and
  the cost says since when. Without such a counter, lifetime is everything recorded here.
- **First used**, entered in the Energy Tracker, or `since: '2018-10'` on a device here (`'YYYY-MM'` or
  `'YYYY-MM-DD'`), prices that
  earlier use as an estimate, shown with ≈. The kWh are spread evenly from then until recording
  began, all bought from the grid at the day rate, as with no battery or solar. Days before the
  tariff rows begin use the UK average for the year (DESNZ Quarterly Energy Prices, table 2.2.4:
  all suppliers and tariffs, Direct Debit, with VAT and without the standing charge).
  `lifetime: false` always uses that.
- An hour above `maxKw` (default 3.5) is taken as a counter glitch and left out.
- Cost follows where the house's power came from in each hour, using `energy.totals` (`load`,
  `import`, `discharge`): the grid at that hour's rate, the battery at the cheap rate, solar free.
  Standing charge isn't included.
- Switching asks first; `confirm: false` on a plug skips that.
- The full table, with every period side by side and month by month, is in the Energy Tracker (0.66.1
  or later), on its Devices page. Opening Devices here as an administrator adds these devices to it,
  and later changes follow. What's changed or removed in the tracker stays that way there.
- With the Energy Tracker (0.68.0 or later), finished days use its figures, so the two apps agree. It
  may know where the house's power came from before Home Assistant did. Today is worked out here. A
  screen that can't reach the tracker (a user who isn't an administrator) uses its own sums throughout.
- Older days are kept in the browser, so the first opening on a new screen takes a few seconds longer.

## The other cards on Devices

- **Dishwasher, washing machine, tumble dryer**: a ring for how far through it is, the time left and
  when it will be done. Anything to see to is in colour. Programmes and settings open from the line
  above the buttons.
- **Battery and inverter**: the battery's health, and the cells' (0 to 50 °C) and the inverter's
  (0 to 80 °C) temperatures on a scale.
- **Sensor batteries**: lowest first, amber under 30% and red under 15%.
- **Solar strings**: each string's power now and today's kWh. The bar runs to the best day of the
  last 30, with a mark at the average. Averages, lifetime and the string check are under **More
  figures**, which stays open on that screen once opened.

## Home Assistant and NAS health

Devices has a card for each. **Home Assistant**: processor, memory, storage, backups, time since it
started, repairs and updates waiting. Processor, memory and storage need an administrator. **NAS**: a
Synology on Home Assistant's Synology DSM integration is found by itself: processor, memory,
temperature, volumes and drives. A volume or drive that isn't healthy, or a NAS over 75 °C, also goes
to Attention on Home.

Options: `nas: { name: 'NAS', id: '…', warm: 65, hot: 75, driveWarm: 50, driveHot: 60 }` (°C; `id` is
the start of its entity names). The temperatures are this dashboard's own defaults, not Synology's
limits. `nas: false` hides the card.

## Look

Settings (the status pill, top right) → **Theme** and **Colours**: light, dark or match the
device, a colour palette, and your own accent colour if you like. Each screen keeps its own.

## Wall tablet

Open Home Assistant on the tablet and pick **Panda Dashboard** in the sidebar.
Settings → ⋮ hides the rest of the sidebar if you want it to fill the screen.

## Updates

Each push to `main` on GitHub that changes the dashboard bumps the version.
Home Assistant shows the update under Settings → Add-ons; turn on
**Auto update** on the add-on's page to install them without asking.


## AC: follow the room sensors

Each AC judges the temperature by its own sensor (often a degree or two off, and only whole degrees).
With two Home Assistant automations and a target helper per room, the AC's setpoint is moved so the
**room sensor** reaches the target. It only acts while an AC is on; it never turns one on or off.

In the dashboard config give each AC room its helper: `acTarget: 'input_number.office_ac_target'`.
The AC stepper on Rooms then sets the room target, and the card says what the unit itself is set to.
Without the helper (or before it exists) the stepper sets the unit's setpoint as before.

```yaml
# AC follows the room sensors — two automations, plus a change to "AC Quick Cool - On".
#
# First create these helpers (Settings → Devices & services → Helpers → Create helper):
#   Number  "Office AC target"          min 16, max 30, step 0.5, input field, unit °C  → input_number.office_ac_target
#   Number  "Living room AC target"     min 16, max 30, step 0.5, input field, unit °C  → input_number.living_room_ac_target
#   Number  "Bedroom 2 AC target"        min 16, max 30, step 0.5, input field, unit °C  → input_number.bedroom_2_ac_target
#   Toggle  "AC follow room sensors"    (then switch it on)                              → input_boolean.ac_follow_room_sensors
# Set the targets to what you want each room to be (e.g. 22 / 22 / 21).
#
# Then: Settings → Automations → Create automation → ⋮ → Edit in YAML, paste one automation, save. Repeat.

# ── 1 ─────────────────────────────────────────────────────────────────────────
alias: AC - follow room sensors
description: >-
  While an AC is on (cool, heat or heat/cool), moves its own setpoint so the ROOM sensor
  reaches the room target (input_number). Setpoint = target + (AC's own reading − room
  sensor), ±1 while the room is more than 0.5 °C off target, rounded to the AC's 1 °C steps,
  kept within target ±3 and 18–30. Never turns an AC on or off. Runs every 5 min, when a
  target changes and 30 s after an AC starts. Switch off input_boolean.ac_follow_room_sensors
  to pause.
triggers:
  - trigger: time_pattern
    minutes: /5
  - trigger: state
    entity_id:
      - input_number.office_ac_target
      - input_number.living_room_ac_target
      - input_number.bedroom_2_ac_target
  - trigger: state
    entity_id:
      - climate.office
      - climate.living_room
      - climate.bedroom_2_ac
    to: [cool, heat, heat_cool]
    for:
      seconds: 30
  - trigger: state
    entity_id: input_boolean.ac_follow_room_sensors
    to: "on"
conditions:
  - condition: state
    entity_id: input_boolean.ac_follow_room_sensors
    state: "on"
variables:
  units:
    - ac: climate.office
      room: sensor.office_temp_humidity_temperature
      target: input_number.office_ac_target
    - ac: climate.living_room
      room: sensor.livingroomsensor_temperature
      target: input_number.living_room_ac_target
    - ac: climate.bedroom_2_ac
      room: sensor.ewelink_snzb_02p_temperature
      target: input_number.bedroom_2_ac_target
actions:
  - repeat:
      for_each: "{{ units }}"
      sequence:
        - variables:
            mode: "{{ states(repeat.item.ac) }}"
            room: "{{ states(repeat.item.room) | float(-99) }}"
            tgt: "{{ states(repeat.item.target) | float(-99) }}"
            acnow: "{{ state_attr(repeat.item.ac, 'current_temperature') | float(-99) }}"
            sp: "{{ state_attr(repeat.item.ac, 'temperature') | float(-99) }}"
            new_sp: >-
              {% if mode in ['cool', 'heat', 'heat_cool'] and room > -99 and tgt > -99 and sp > -99 %}
                {% set off = (acnow - room) if acnow > -99 else 0 %}
                {% set off = [[off, -3] | max, 3] | min %}
                {% set err = room - tgt %}
                {% set trim = -1 if err > 0.5 else (1 if err < -0.5 else 0) %}
                {% set want = (tgt + off + trim) | round(0) %}
                {% set want = [[want, tgt - 3] | max, tgt + 3] | min | round(0) %}
                {{ [[want, 18] | max, 30] | min | int }}
              {% else %}-1{% endif %}
        - if:
            - condition: template
              value_template: "{{ new_sp | int(-1) > 0 and (new_sp | float) != sp }}"
          then:
            - action: climate.set_temperature
              target:
                entity_id: "{{ repeat.item.ac }}"
              data:
                temperature: "{{ new_sp | int }}"
mode: queued
max: 3

# ── 2 ─────────────────────────────────────────────────────────────────────────
alias: AC - manual setpoint becomes room target
description: >-
  When a person changes an AC's setpoint (remote, airconwithme app, HA's own card) rather
  than an automation, that value becomes the room target, so "AC - follow room sensors"
  doesn't undo it.
triggers:
  - trigger: state
    entity_id:
      - climate.office
      - climate.living_room
      - climate.bedroom_2_ac
    attribute: temperature
conditions:
  - condition: state
    entity_id: input_boolean.ac_follow_room_sensors
    state: "on"
  - condition: template
    value_template: >-
      {{ trigger.to_state.context.parent_id is none
         and trigger.to_state.state in ['cool', 'heat', 'heat_cool']
         and trigger.to_state.attributes.temperature is number }}
variables:
  targets:
    climate.office: input_number.office_ac_target
    climate.living_room: input_number.living_room_ac_target
    climate.bedroom_2_ac: input_number.bedroom_2_ac_target
actions:
  - action: input_number.set_value
    target:
      entity_id: "{{ targets[trigger.entity_id] }}"
    data:
      value: "{{ trigger.to_state.attributes.temperature }}"
mode: queued
max: 5

# ── 3: change to your existing "AC Quick Cool - On" ───────────────────────────
# Add this as the FIRST action, otherwise "follow room sensors" moves the ACs off 20 °C
# straight away (it would cool to the room targets instead):
#
#  - action: input_number.set_value
#    target:
#      entity_id:
#        - input_number.office_ac_target
#        - input_number.living_room_ac_target
#        - input_number.bedroom_2_ac_target
#    data:
#      value: 20
```

## Car: efficiency

The Car page's **Efficiency** panel shows miles per kWh, Wh per mile or pence per mile (a switch, kept on
each screen), by week and by how cold the day was. The energy
is what left the car's battery: the fall in its charge level plus what went in, so preconditioning,
sentry and standing are included.

- It needs the car's `odometer` and `soc` sensors in Home Assistant's long-term statistics, and starts
  when those do. `ev.batteryKwh` has to be right, as every figure is scaled by it.
- What went in is the Wall Connector's kWh less `ev.chargeLoss` (0.1), without guests' cars. A rise in
  the charge level while it gave nothing is counted as charging away from home.
- Pence per mile follows what was paid through the battery, like fuel in a tank: each charge is blended
  with what's already in there, charging loss included. Each hour costs what it does in Charging totals
  (grid at its rate, house battery at the cheap rate, solar free). Charging away from home costs
  `ev.awayPence` (p/kWh); without that its price isn't known, so it takes the battery's own.
- Temperatures come from the Energy Tracker, else from `heatPump.outdoorTemp`.
- A week needs 20 miles, and a temperature band 60, to be shown.

## Washing machine

A **Washing machine** card on Devices for a Samsung washer added through Home Assistant's SmartThings integration or [LocalThings](https://github.com/mbillow/localthings) (local, no cloud). It shows what the machine is doing, the wash phase (weighing, washing, rinsing, spinning), a progress bar, the finish time, Smart control and child lock, and the last wash (start, end and length) from history. Buttons: Start, Pause, Resume and Stop (Stop asks first). While it isn't washing you can set the temperature, spin speed, number of rinses and bubble soak. A chip on the room's Home tile links to the card, and Attention shows "finished: ready to unload" for `doneAlertHours` after a wash (default 2; 0 turns it off).

If Home Assistant loses touch with the machine mid-wash, its state can stay at running for good. Once the finish time is 20 minutes past with no change, the wash counts as over: the chip shows when it was due to finish (then off, the next day).

1. Add the SmartThings integration with the washer, or LocalThings. With LocalThings, rename its entities to the names below (`sensor.washing_machine_machine_state`, `_job_state` for its Progress, `_progress` for Progress percent, `_completion_time` for Estimated finish, `select.washing_machine_water_temperature`, `_spin_level`, `binary_sensor.washing_machine_remote_control` for Smart control); its Start / Pause / Stop buttons and rinse select are used automatically.
2. In `config.js`:

   ```js
   washer: { name: 'Washing machine', room: 'Kitchen', state: 'sensor.washing_machine_machine_state' },
   ```

   The other entities (job state, progress, completion time, the operating-state select, remote control, child lock, water temperature, spin level, rinse cycles, bubble soak) are found from the `state` id. Set `progress`, `finish` and so on only if yours are named differently.
3. On the machine, switch it on and press **Smart Control** to use it from the dashboard.

Notes:

- Samsung washers go offline when switched off, so their entities are unavailable then and the card shows only the last wash.
- Home Assistant can't choose the programme: Start runs the one set on the dial. It can't switch the washer on either.
- View-only screens see the card but can't use the buttons or settings.

## Tumble dryer

A **Tumble dryer** card on Devices for a dryer added through the [ConnectLife](https://github.com/oyvindwe/connectlife-ha) integration (Hisense, Gorenje, ASKO and others). It shows:

- what it's doing (drying, paused, waiting to start, anti-crease, finished), a progress bar, the time left and the finish time
- the checks: **water tank full**, **clean the lint filter**, an **error code** or alarm, and the door. When all is well it says so in one line.
- the programme and dryness, the programme's own energy estimate and what it would cost at the current rate, energy used today, this month's kWh from its smart plug, and the plug's power while it runs
- the last dry and this week's dries (count and total time), from history

Buttons: Start (asks first, and warns if the water tank is full), Pause, Resume and Stop (asks first). While it isn't drying you can pick the programme, dryness and drying level, and switch anti-crease, natural dry, child lock, drum light and mute. A chip on the room's Home tile links to the card. Attention on Home shows water tank full (warning), clean the filter (info), an error (critical) and "finished: ready to unload" for `doneAlertHours` after a dry.

```js
dryer: {
  name: 'Tumble dryer', room: 'Kitchen',
  status: 'sensor.tumble_dryer_machine_status',
  plug: { switch: 'switch.tumble_dryer_plug', power: '…', today: '…', month: '…' },   // optional
  // doneAlertHours: 2, filterAlert: false,
},
```

The other entities are found from the `status` id (`sensor.<prefix>_machine_status`). In the plugs list on Devices, `guard: 'dryer'` on the dryer's plug changes the confirmation while it's drying, because switching the plug off stops the dry mid-cycle.

Notes:

- Start stays greyed out until remote control is allowed on the dryer (ConnectLife app or the machine), and while the door is open.
- Many ConnectLife entities are disabled by default and aren't needed.

## Room sleep mode

A **Sleep mode** button (moon icon) on a room's Home tile stops movement from switching that room's light on, so someone can sleep there. It's an `input_boolean` the room's motion-light automation checks; the dashboard only switches it.

1. Add the helper (Settings → Devices & services → Helpers → Toggle, or in `configuration.yaml`):

   ```yaml
   input_boolean:
     living_room_sleep_mode:
       name: Living room sleep mode
       icon: mdi:sleep
   ```

2. In the motion-light automation, add the helper to the condition of the step that turns the light **on** (leave the turn-off part alone, so a light switched on by hand still goes off once the room is empty):

   ```yaml
   - if:
     - condition: state
       entity_id: input_boolean.living_room_sleep_mode
       state: 'off'
     - condition: state
       entity_id: switch.living_room_light_switch
       state: 'off'
     # …the existing light-level condition
     then:
     - action: switch.turn_on
   ```

3. In `config.js`, on the room: `sleep: 'input_boolean.living_room_sleep_mode'` (or `sleep: { id, name }` for another label). A moon shows in the room's header while it's on. Until the helper exists the button is greyed out.

## Room motion off

A **Motion off** button (crossed-out motion icon) on a room's Home tile stops movement switching that room's light on, for as long as it's on. It works exactly like Sleep mode: an `input_boolean` the motion-light automation checks.

1. Add the helper:

   ```yaml
   input_boolean:
     office_motion_disabled:
       name: Office motion disabled
       icon: mdi:motion-sensor-off
   ```

2. In the office motion-light automation, add this to the condition of the step that turns the light **on** (leave the turn-off part alone):

   ```yaml
   - condition: state
     entity_id: input_boolean.office_motion_disabled
     state: 'off'
   ```

3. In `config.js`, on the room: `motionOff: 'input_boolean.office_motion_disabled'` (or `{ id, name }`). The chip turns orange and a crossed-out motion icon shows in the room's header while it's on. Until the helper exists the button is greyed out.

## Radiator valve: day/night schedule

A room's radiator valve dialog (tap the radiator chip) shows a **Schedule** when these helpers
exist. `<p>` is the climate id without `climate.` and `_thermostat`, so for
`climate.2f_bedroom_trv_thermostat` it is `2f_bedroom_trv`:

| Helper (Settings → Helpers) | Entity id |
|---|---|
| Toggle | `input_boolean.<p>_schedule` (on/off; optional) |
| Number, °C, step 0.5 | `input_number.<p>_day_target`, `input_number.<p>_night_target` |
| Date/time, time only | `input_datetime.<p>_day_start`, `input_datetime.<p>_night_start` |

The dashboard only changes the helpers; an automation sets the valve. It changes the target at the
two start times, again straight away when a helper changes, at start-up and when the valve comes
back online. A target changed by hand lasts until the next start time. Other ids can be named with
`trv: { climate, schedule: { on, day, night, dayStart, nightStart } }`, and `schedule: false` hides it.

```yaml
alias: Radiator valve day/night schedule (Panda Dashboard)
triggers:
  - trigger: time
    at: input_datetime.<p>_day_start
  - trigger: time
    at: input_datetime.<p>_night_start
  - trigger: state
    entity_id: [input_number.<p>_day_target, input_number.<p>_night_target,
                input_datetime.<p>_day_start, input_datetime.<p>_night_start]
  - trigger: state
    entity_id: input_boolean.<p>_schedule
    to: "on"
  - trigger: homeassistant
    event: start
  - trigger: state
    entity_id: climate.<p>_thermostat
    from: unavailable
variables:
  want: >-
    {% set ds = states('input_datetime.<p>_day_start') %}
    {% set ns = states('input_datetime.<p>_night_start') %}
    {% set t = now().strftime('%H:%M:%S') %}
    {% set day = (ds <= t < ns) if ds < ns else (t >= ds or t < ns) %}
    {{ states('input_number.<p>_day_target' if day else 'input_number.<p>_night_target') | float(0) }}
conditions:
  - condition: state
    entity_id: input_boolean.<p>_schedule
    state: "on"
  - "{{ want > 0 and states('climate.<p>_thermostat') not in ['unavailable', 'unknown']
       and state_attr('climate.<p>_thermostat', 'temperature') | float(0) != want }}"
actions:
  - action: climate.set_temperature
    target:
      entity_id: climate.<p>_thermostat
    data:
      temperature: "{{ want }}"
mode: queued
```

## Car picture from Tesla

The Car page can show Tesla's own pictures of your car instead of the drawing. Add `render` to `ev` in `config.js`:

```js
render: { options: '$MTY62,$PN01,$WY19P,$IPB10', views: ['3qtr', 'side', 'rear'] },
```

- `options`: Tesla configurator option codes (trim, paint, wheels, interior). Model Y 2025+: paint `PN01` Stealth Grey, `PN00` Quicksilver, `PPSW` Pearl White, `PBSB` Solid Black, `PR01` Ultra Red; wheels `WY19P` 19" Crossflow, `WY20A` 20" Helix 2.0; interior `IPB10` black, `IPW10` white. `model` defaults to `my` (Model Y).
- `views`: any of `3qtr`, `side`, `rear`, `front`, `interior`. Swipe between them (dots or arrows on a PC).
- The pictures are rendered live by Tesla and fetched from `static-assets.tesla.com` by the screen showing the page; nothing is stored in the add-on. Charging, frunk/boot open and sentry show as badges on the picture, tyre pressures underneath.
- If Tesla returns nothing usable (a wrong code gives an error or a shadow-only picture) the drawing is shown instead, and it tries again after 10 minutes. Unofficial: Tesla can change this at any time.

## Week page

Add a `week` block to config.js (see the example in `js/config.js`) and a **Week** page appears after Home. Remove the block to hide it.

**Calendars.** Events come from Home Assistant's `calendar.*` entities, read with `calendar.get_events` for the week shown. For Apple/iCloud calendars add the **CalDAV** integration (server `https://caldav.icloud.com`, your Apple ID and an app-specific password from appleid.apple.com). Google calendars use the **Google Calendar** integration. Every calendar is shown unless you list `calendars` or `hide` some. The same event on two calendars (same title and start) is shown once.

**Work start times.** Create one helper per workday so every screen shares the same start times (Settings → Devices & services → Helpers → Create helper → Date and/or time → *Time*):

```yaml
input_datetime:
  work_start_mon: { name: Work start Monday, has_date: false, has_time: true, initial: "08:00" }
  work_start_tue: { name: Work start Tuesday, has_date: false, has_time: true, initial: "08:00" }
  work_start_wed: { name: Work start Wednesday, has_date: false, has_time: true, initial: "08:00" }
  work_start_thu: { name: Work start Thursday, has_date: false, has_time: true, initial: "08:00" }
```

(If you create them in YAML, leave `initial` out once they exist, or a restart resets them.) Without the helpers, start times are saved on each screen. Optional `input_number.work_hours_<day>` overrides that day's hours.

**Annual leave.** A calendar event whose title starts with "Annual leave" (capitals don't matter) removes the work block from every day it covers. An all-day event always counts; a timed one only if it covers the whole of that day's work. To use another title, set `week.work.leave` to a regular expression, e.g. `leave: '^(annual leave|day off)'`; `leave: false` turns this off. Events on calendars in `hide` aren't read.

**Alternating items.** A routine item with `cycle: ['Refuse', 'Recycling']` and `from` (a date in a Refuse week) changes its name every week; `{}` in `label` is replaced, e.g. `label: '{} bin out'`.

**Ticking off a routine item.** Give a routine item `doneWhen: 'input_boolean.…'`; while it's on, the item is shown ticked for the current week. For example, an automation can turn it on when you've been in a zone for 20 minutes on Saturday or Sunday, and another turns it off at Monday 00:00:

```yaml
- alias: Week - visit done
  triggers: [{ trigger: zone, entity_id: person.you, zone: zone.visit, event: enter }]
  conditions: [{ condition: time, weekday: [sat, sun] }]
  actions:
    - wait_for_trigger: [{ trigger: zone, entity_id: person.you, zone: zone.visit, event: leave }]
      timeout: "00:20:00"
      continue_on_timeout: true
    - if: [{ condition: template, value_template: "{{ wait.trigger is none }}" }]
      then: [{ action: input_boolean.turn_on, target: { entity_id: input_boolean.visit_done } }]
- alias: Week - reset visit
  triggers: [{ trigger: time, at: "00:00:00" }]
  conditions: [{ condition: time, weekday: [mon] }]
  actions: [{ action: input_boolean.turn_off, target: { entity_id: input_boolean.visit_done } }]
```

View-only screens see everything but can't change start times.


## Damp and condensation

Rooms has a **Damp and condensation** panel for every room with both a temperature and a humidity sensor. For each room it shows:

- humidity and dew point now
- **Cold corners:** the humidity against the coldest parts of the outside walls. The surface is taken as outside + 0.75 × (room − outside), the UK design line for avoiding mould. Under 75% is fine, 75–80% is worth keeping an eye on, and 80% or more is a mould risk.
- the hours in the last 7 days with the room at 65% or more

The outside temperature and dew point come from the weather entity. The panel also says whether airing out will help, which it does when the outside air is drier.

Attention on Home flags a room whose cold corners have been at 80%+ (or the room itself at 70%+) for 3 hours.

Options (all optional): `damp: { f: 0.75, high: 65, watch: 75, risk: 80, alertHours: 3, rooms: ['Kitchen'], outdoor: 'sensor.…', outdoorHumidity: 'sensor.…' }`. `damp: false` turns it off.

## Garage

A small building drawn at the top of the left column on Home, beside the house roof, for a garage (or shed) sensor. It shows the temperature, humidity, a line of the last 24 hours and that day's low–high. Near freezing, the temperature turns blue and a snowflake shows.

Tap (or click) the building for its history: 24 hours (5-minute readings), 7 days (hourly) and 30 days or a year (each day's high, average and low), with humidity underneath, the low and high with when they happened, the average, and how long it was at or below the frost line. The frost line is drawn when readings come within 3° of it. The chosen range is remembered on each screen.

```js
garage: {
  name: 'Garage',
  temp: 'sensor.garage_temperature', hum: 'sensor.garage_humidity',
  frostBelow: 3,      // Attention item (and a snowflake on the building) at or below this °C; false = off
  dampAbove: false,   // e.g. 85: Attention item at or above this % humidity
},
```

The garage isn't heated, so it's left out of the house average in the greeting, the room balance and chart on Rooms, and the damp panel. Add its battery sensor to `devices.sensorBatteries` for the low-battery warning and the Devices list.

## Robot vacuum: parts and cleaning

Rooms → Vacuum lists each part the Dreame integration reports (`sensor.<vacuum>_<part>_left` and `_time_left`): brushes, filter, sensors, wheel, descaler and others, depending on the model. Each shows the % left and the cleaning hours (or days) left. **Reset** presses `button.<vacuum>_reset_<part>` after you fit a new part or clean it. Sensors and wheel are cleaning reminders: 0% means clean them now.

Parts at 10% or less turn red and appear in Attention. Change the threshold with `vacuum.partsDue`.

## Dishwasher: salt, rinse aid and filter

Home Connect's event sensors for salt, rinse aid, filter cleaning and machine care are **disabled in Home Assistant by default**. Enable them (Settings → Devices → the dishwasher → the hidden sensors), and the Devices card shows Salt / Rinse aid / Filter / Machine care. Attention on Home says when one is low, empty or due. No config is needed: they're found by name next to the operation state sensor.

## Car: cabin temperature

Under the car buttons, **Cabin temperature** has − / + to set the car's climate target (`climate.set_temperature` on the car's `climate` entity, in its own steps and limits, usually 15–28 °C in 0.5° steps). Taps are gathered for a moment and sent once. Setting it while the climate is off stores it in the car; **Climate on** then warms or cools the cabin to it. It's hidden when the car has no live data and is inert on view-only screens.

## Car: charging schedule

Enable Tesla Fleet's disabled sensors *Scheduled charging pending*, *Preconditioning enabled*, *Preconditioning* and *Battery heater*. The car card then shows a "Charges at 00:15" chip, plus chips while it preconditions or warms its battery. Tonight's plan uses the car's own start time and shows its departure and preconditioning.

The start and departure times are read from the Tesla Fleet diagnostics, so they need an admin login. The car card warns when the car has no schedule, because it would then start charging, at the peak rate, as soon as it's plugged in. It also warns when the schedule starts outside the cheap hours. `ev.schedule: false` hides all of this.

## Car: guest charging

When someone else's car is on your Wall Connector, the Car page can list it as a **Guest** session and keep it out of your car's sessions, costs, totals and petrol comparison. The charger can't tell cars apart, so Home Assistant works it out from your own car: it's yours as soon as your car reports being plugged in at home, and a guest's once the charger has run for 15 minutes without that (counted from the start of the session). A late report from your car turns it back.

Add this under `template:` in `configuration.yaml` with your own car's entities, then reload template entities. The Car page finds the two sensors by name; `ev.guest` in `config.js` renames them or, set to `false`, turns this off.

```yaml
  - triggers:
      - trigger: state
        entity_id:
          - binary_sensor.tesla_wall_connector_vehicle_connected
          - binary_sensor.tesla_wall_connector_contactor_closed
          - binary_sensor.espteslasolar_charger
          - sensor.model_y_charging
          - device_tracker.model_y_location
      - trigger: time_pattern
        minutes: "*"
    variables:
      prev: "{{ states('sensor.car_on_charger') }}"
      plug: "{{ states('binary_sensor.tesla_wall_connector_vehicle_connected') }}"
      # A new plug-in: off -> on, or on with no session known (not unavailable -> on)
      fresh: >
        {{ plug == 'on' and (prev not in ['checking', 'mine', 'guest']
           or (trigger.platform == 'state' and trigger.from_state is not none
               and trigger.entity_id == 'binary_sensor.tesla_wall_connector_vehicle_connected'
               and trigger.from_state.state == 'off')) }}
      since: "{{ now().isoformat() if fresh else state_attr('sensor.car_on_charger', 'since') }}"
      running_min: >
        {% set c = states.binary_sensor.tesla_wall_connector_contactor_closed %}
        {{ ((now() - c.last_changed).total_seconds() / 60) if c and c.state == 'on' else 0 }}
      # Only reports from about the plug-in onwards count: the last reading can be old
      mine: >
        {% set from = (as_datetime(since, now()) - timedelta(minutes=2)) %}
        {% set ble = states.binary_sensor.espteslasolar_charger %}
        {% set fleet = states.sensor.model_y_charging %}
        {{ (ble is not none and ble.state == 'on' and ble.last_changed >= from)
           or (fleet is not none and is_state('device_tracker.model_y_location', 'home')
               and fleet.state in ['starting', 'charging', 'stopped', 'complete', 'no_power']
               and (fleet.last_changed >= from or (fleet.state == 'charging' and running_min >= 12))) }}
    sensor:
      - name: Car on charger
        unique_id: car_on_charger
        icon: mdi:car-electric
        state: >
          {% if plug == 'off' %}no_car
          {% elif plug != 'on' %}{{ prev if prev in ['no_car', 'checking', 'mine', 'guest'] else 'no_car' }}
          {% elif mine or (prev == 'mine' and not fresh) %}mine
          {% elif fresh %}checking
          {% elif prev == 'guest' %}guest
          {% elif running_min >= 15 and not is_state('sensor.model_y_charging', 'unavailable') %}guest
          {% else %}checking{% endif %}
        attributes:
          since: "{{ since if plug != 'off' else none }}"
  # Energy put into other people's cars, all time. Follows the charger's session counter
  # (which restarts at each plug-in), so a session recognised as a guest after 15 minutes is
  # still counted from its start, and one that turns out to be mine is taken back off.
  - triggers:
      - trigger: state
        entity_id:
          - sensor.tesla_wall_connector_session_energy
          - sensor.car_on_charger
    conditions:
      - condition: template
        value_template: "{{ has_value('sensor.tesla_wall_connector_session_energy') and has_value('sensor.car_on_charger') }}"
    variables:
      who: "{{ states('sensor.car_on_charger') }}"
      session: "{{ states('sensor.tesla_wall_connector_session_energy') | float(0) }}"
      total: "{{ states('sensor.guest_car_charging_energy') | float(0) }}"
      counted: "{{ state_attr('sensor.guest_car_charging_energy', 'counted') | float(0) }}"
    sensor:
      - name: Guest car charging energy
        unique_id: guest_car_charging_energy
        icon: mdi:car-clock
        unit_of_measurement: kWh
        device_class: energy
        state_class: total
        state: >
          {% if who == 'guest' %}{{ (total + (session - counted if session >= counted else session)) | round(3) }}
          {% elif who in ['mine', 'checking'] %}{{ (total - counted) | round(3) }}
          {% else %}{{ total }}{% endif %}
        attributes:
          # kWh of the session now plugged in that the total already includes
          counted: "{{ session if who == 'guest' else 0 }}"
```

## Car: versus petrol

`ev.compare = { name, mpg, petrolPence, since, startMiles }` adds a **Versus petrol** panel under Charging totals. It works out what the car's miles (odometer − `startMiles`) would have cost in fuel at `mpg` (UK mpg; use the real-world figure, not the official one) and `petrolPence` a litre (the average over the period). It sets that against the lifetime charging cost, and shows the saving, the pence a mile of each, and about how much a year that saving comes to since `since` (`'YYYY-MM-DD'`, when the EV arrived; shown after 30 days). Fuel only: tax, servicing and insurance aren't counted. Public charging isn't counted either, because the Wall Connector can't see it. Leave `ev.compare` out to hide the panel.

**Solar charging.** When `energy.totals.import` and `energy.totals.discharge` are set, each hour of car charging is split into grid, battery and solar: grid import counts towards the car first, then battery discharge, and anything the car took beyond those must have been your own solar. Solar is counted as free; battery energy is priced at the cheap rate. Charging totals gains a **From solar** column (Cheap rate is then the share of the energy you *bought*), Recent charging tags mostly-solar sessions **Solar**, and Versus petrol notes how much solar the car used and what it would have earned exported. It's worked out per hour, so in a mixed hour the solar share is a lower bound.
