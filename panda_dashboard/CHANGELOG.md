# Changelog

## 0.3.193
- Battery: "Empty at" counts what it still gives after the charge reads 0% (`usableKwh` and `belowZeroKwh` in `config.js`), and the charge is shown to one decimal place

## 0.3.192
- Home's battery bar: what will be left at off-peak, on the bar

## 0.3.191
- Washing machine: not running for ever when the link to it drops mid-wash

## 0.3.190
- Home: every card to be read at a glance, with the words in tooltips

## 0.3.189
- Rooms: names in full, even damp rows, a ninth chart colour; readable WC when lit

## 0.3.188
- Plugs and appliances use the Energy Tracker's figures for finished days, so the two apps agree

## 0.3.187
- Plugs and appliances always reach the Energy Tracker, even when its list was started there; the date a device was first used can be entered in the tracker

## 0.3.186
- Devices: appliance, battery, Home Assistant, NAS, sensor and solar cards as rings, gauges and tiles; the list of plugs goes to the Energy Tracker, which has the full table

## 0.3.185
- Devices: plugs and appliances as tiles with live power, a period picker, each one's share and a small chart

## 0.3.184
- Week fits one screen; car efficiency in mi/kWh, Wh/mile or p/mile; estimated lifetime cost for appliances used before recording; solar panels sit on their figures on Home

## 0.3.183
- Home on a wide screen: battery, today and charging slots beside the house; attention at the top right, above COP

## 0.3.182
- Battery plan allows for the cold and Home warns when it will run out; solar string check; car efficiency; the Energy Tracker's drift watch in Attention

## 0.3.181
- Home: tall windows (half a 4K screen) get the house across the top and the cards in a row under it

## 0.3.180
- Home: the small battery card and its power line also show what reaches the house after the inverter

## 0.3.179
- Home and Energy: battery discharge shows what reaches the house after the inverter, like the Sigen app; time to empty still uses the battery's own power

## 0.3.178
- Home: the front door is a small card at the top right of the house that opens a window with the picture, live view and recent rings; delete buttons back on the ring photos

## 0.3.177
- Back-to-top button on every page; Home cards lift and light up instead of tilting; Home keeps updating when a time sensor is unavailable

## 0.3.176
- Devices: lifetime use of each plug and appliance, from its own counter where it has one

## 0.3.175
- Home: a solid house with the roof in line with the rooms, expected solar for the day, cards that open their page, shortcuts moved into the house

## 0.3.174
- Rates come from the Energy Tracker; solar forecast; what each plug and appliance uses and costs, with history; Home Assistant and NAS health; hot water changeovers no longer count as short cycles

## 0.3.173
- Reconnects by itself after a Home Assistant restart; opens faster (page drawn before the Supervisor answers, scripts cached until an update); COP stays while the tracker recalculates; unused settings removed

## 0.3.172
- Home car card: keep showing the last known charge when the car is asleep or away

## 0.3.171
- Home car card: charge % inside the bar, like the battery card

## 0.3.170
- Home car card: charge bar and time to full; live Bluetooth charge level while charging

## 0.3.169
- Week page: annual leave in the calendar removes that day's work

## 0.3.168
- Price the hours either side of a rate change correctly; cost so far uses each hour's own rate

## 0.3.167
- Car page: guest charging sessions, recognised automatically and kept out of the car's own totals

## 0.3.166
- Car page: ev.ignore leaves out times when someone else's car was on the charger

## 0.3.165
- Robot vacuum: show when a command is being sent, and say so when the robot can't be reached

## 0.3.164
- Heat pump cycling: count short cycles (short run + quick restart) instead of short runs

## 0.3.163
- COP card: show the last figures at once, remember the tracker's address

## 0.3.162
- COP card: refresh every 5 minutes and show when it was updated

## 0.3.161
- Heat pump cycling: count runs from the compressor's on/off record; optional cyclesPower for the trace

## 0.3.160
- Devices: tumble dryer card (ConnectLife) with checks, energy and controls; Home chip and Attention; dryer plug guard

## 0.3.160
- Devices: Tumble dryer card (ConnectLife): status, time left, checks (water tank, lint filter, errors), energy and cost, last dry and this week, start/pause/stop and settings; Home chip and Attention items
- Smart plugs: `guard: 'dryer'` warns before cutting a plug while the dryer is drying

## 0.3.159
- Car page: count solar charging as free (hourly grid/battery/solar split), From solar column, Solar session tag

## 0.3.158
- Car page: Versus petrol panel (fuel cost of the same miles in a petrol car vs charging cost)

## 0.3.157
- COP card: remove the "up to" range figure

## 0.3.156
- Heat pump card: tank rise since the reheat started, not the last 30 min

## 0.3.155
- Heat pump COP card: show "up to" range from HA (high, high_heating, high_hot_water, range_offset attributes) when present

## 0.3.154
- Heat pump: remove the live "Now" COP from the COP card

## 0.3.153
- Heat pump: water pressure warnings only with the pump off

## 0.3.152
- Heat pump: expected COP under each COP figure, outdoor temperature on the heat pump card

## 0.3.151
- Heat pump card: primary water pressure, with Attention items outside the normal range

## 0.3.150
- Heat pump card: flow rate and today's kWh on their own lines

## 0.3.149
- Heat pump card: show the water flow rate while it runs

## 0.3.148
- COP card: live COP from Home Assistant, 12-month SCOP, says when the tracker's figures are metered

## 0.3.147
- Washer card: support LocalThings (local Samsung) as well as SmartThings

## 0.3.146
- Tariff: sample each 5-min step at its middle so a late rate change at midnight isn't counted as peak

## 0.3.145
- Car page: follow E.ON Next's planned slots (plan, price strip, advice, chip)

## 0.3.144
- Home: cheap charging slots card (upcoming E.ON Next smart-charging slots)

## 0.3.143
- Car card: cheap slot chip; car sessions use live rates where the tracker follows a price sensor

## 0.3.142
- Tariff: price import from the live HA rate sensor (E.ON smart slots priced as cheap)

## 0.3.141
- Devices: ask before switching a smart plug on or off

## 0.3.140
- Garage: tap the building for a temperature history dialog

## 0.3.139
- Solar now: add up the roof and ground-mount strings

## 0.3.138
- Front door: × on each ring picture deletes it from the media folder

## 0.3.137
- Front door: rings go under the picture when the card is narrow (container query)

## 0.3.136
- Home: garage building for an outbuilding sensor (config.garage)

## 0.3.135
- Front door: smaller ring thumbnails on PC (fixed 140 px instead of stretching)

## 0.3.134
- Rooms: page no longer jumps while the robot vacuum runs

## 0.3.133
- Home: Motion off button for rooms (Office)

## 0.3.132
- Front door card: fixed-size picture (16:9, at most 560 px wide)

## 0.3.131
- Front door card: bigger picture, facts fill the space beside it

## 0.3.130
- Look refresh: Home layout, side cards, Attention, Today tiles, Energy headline figures

## 0.3.129
- Tidy-up: shared clock and forecast, drop unused exports, merge duplicate CSS rules

## 0.3.128
- Hot water tank: remove the estimated hot water left

## 0.3.127
- Hot water tank: show estimated hot water left

## 0.3.127
- Hot water tank: estimated hot water left (%), on the Energy tank card and the Home heat pump card (from sensor.hot_water_remaining)

## 0.3.126
- Room temperature chart: 5-minute history, lines end at live readings

## 0.3.125
- Tank chart: 5-minute history, line ends at the live reading

## 0.3.123
- Car: charging totals table fits on phones (no sideways page scroll)

## 0.3.122
- Stop the page jumping when switching heat pump cycling range or floor plan mode

## 0.3.121
- Heat pump cycling: add Today range (midnight to midnight)

## 0.3.120
- Grid card: show On Grid instead of on_grid

## 0.3.119
- Wrap the Home summary line on phones

## 0.3.118
- Fix Energy page freezing when Home Assistant is slow to answer

## 0.3.117
- Battery card: always show the Sigen EMS mode

## 0.3.116
- Show readable EMS mode with Sigenergy 2.0 status keys

## 0.3.115
- Car: cabin temperature setting on the car card

## 0.3.114
- Damp watch, vacuum parts, dishwasher supplies, car charging schedule

## 0.3.114
- Rooms: damp and condensation panel (dew point, cold-corner humidity, 7-day humid hours) and Attention alerts
- Rooms → Vacuum: parts and cleaning reminders with reset, Attention when due
- Dishwasher: salt, rinse aid, filter and machine care status from Home Connect's event sensors
- Car: the car's own charging schedule, departure and preconditioning; warns when it would charge at peak

## 0.3.113
- Heat pump card: a tank rise with radiator-level flow is heating, not hot water

## 0.3.112
- Devices: washing machine card (SmartThings) with start/pause/stop and settings

## 0.3.111
- Heat pump card: count tank rise only since the water heater switched off

## 0.3.110
- Remove explanatory footnotes (charging totals, recent charging, solar strings averages, heat pump cycling)

## 0.3.109
- Car page: time to full at the live charging rate

## 0.3.108
- Remove personal details from docs, comments and the example config

## 0.3.107
- Car page: show Tesla's configurator pictures of the car (swipe between views)

## 0.3.106
- Week page: remove the Template view

## 0.3.105
- Week page: routine items can rotate their name weekly (which bin goes out)

## 0.3.104
- Week page: remove the To-do, Things that touch work and Every week panels

## 0.3.103
- Week page: weekly timetable from HA calendars, work start helpers and routine config

## 0.3.102
- Heat pump: a fresh low flow near its target is heating, even if Samsung says heating is off

## 0.3.101
- Energy: move heat pump cycling panel from Devices to Energy

## 0.3.100
- Devices: heat pump cycling chart (hourly kWh, 5-minute power, run stats)

## 0.3.99
- Rooms: comfort band on Last 24 hours ±1° (config.comfortBand)

## 0.3.98
- Home: Sleep mode button icon-only (moon)

## 0.3.97
- Home: Sleep mode button on room tiles (living room)

## 0.3.96
- Vacuum: keep More settings open across re-renders

## 0.3.95
- Radiator valve schedule: rename row highlight class to is-now

## 0.3.94
- Radiator valve dialog: day/night schedule from HA helpers

## 0.3.93
- Home: COP bar red / amber / green by cheap and day-rate breakevens

## 0.3.92
- Home: yesterday shows net cost after income; no estimate symbol

## 0.3.91
- Home: yesterday's figure includes Energy Tracker extra income

## 0.3.90
- Home: 'Net income today £X' with the breakdown on hover

## 0.3.89
- Gas rate in Settings; Home net cost after Energy Tracker income

## 0.3.88
- Home: drop the breakeven text under the COP gas bar

## 0.3.87
- Home: gas breakeven from today's average import price

## 0.3.86
- Home: COP card shows a gas breakeven bar instead of Design

## 0.3.85
- Car: Refresh button; label readings taken before the car fell asleep

## 0.3.84
- AC cards: room target when the AC follows the room sensor

## 0.3.83
- Home: radiator valve (TRV) chip and dialog on room tiles

## 0.3.82
- Home: Attention card at the top of the right column

## 0.3.81
- Home: Today so far keeps only yesterday's net cost; import by rate as a bar

## 0.3.80
- Home: PC power button on a room tile (wake when off, shut down when on)

## 0.3.79
- Heat pump power: take off loads on the same circuit (heatPump.subtract)

## 0.3.78
- Home: yesterday's net cost under today's

## 0.3.77
- Doorbell ring pictures: the doorbell media folder by default, no config change needed

## 0.3.76
- Battery plan, grid carbon, doorbell ring pictures, flow-climb hot water

## 0.3.75
- Tidy-up after a health check

## 0.3.74
- Dishwasher card: even spacing above the Start buttons, drop the eco-wash cost line

## 0.3.73
- Energy: hot water tank chart uses the panel's width and is taller

## 0.3.72
- Rooms: Last 24 hours chart fills its panel

## 0.3.71
- Move the hot water tank panel from Rooms to Energy

## 0.3.70
- Heat pump: a water heater 'off' after the tank's last rise ends hot water

## 0.3.69
- Remove the Map page

## 0.3.68
- Revert "Home: COP card shows where today's electricity went (heating / hot water / other)"

## 0.3.67
- Home: COP card shows where today's electricity went (heating / hot water / other)

## 0.3.66
- Home: heat pump COP card above the front door card

## 0.3.65
- Home: COP card leads with heating and hot water COP

## 0.3.64
- Power today: use the recorded load and battery sensors

## 0.3.63
- Map: Refresh asks phones for a fresh location

## 0.3.62
- Vacuum map: zoom and pan, fitted to the map

## 0.3.61
- View-only dashboard for other Home Assistant users

## 0.3.60
- Map page: rename People to Map, show/hide each person, tracked items

## 0.3.59
- People page: phones on a street map with today's trails

## 0.3.58
- Solar strings: convert live counter to kWh by its unit (Sigen PV counters are MWh)

## 0.3.58
- Solar strings: lifetime read in the counter's own unit (the inverter reports MWh)

## 0.3.57
- Solar strings: lifetime generation per string and in total

## 0.3.57
- Solar strings: lifetime generation per string and in total

## 0.3.56
- Home: drop the cheap-rate time from the summary line

## 0.3.56
- Home: drop the cheap-rate time from the summary line

## 0.3.55
- Charging totals: ev.chargedIn moves known month totals out of 'before records' into their year

## 0.3.55
- Charging totals: ev.chargedIn adds monthly totals from before Home Assistant recorded the charger to their own year

## 0.3.54
- Car: show pending software updates and add Install now

## 0.3.53
- Heat pump: count a sustained draw with the heating off as hot water

## 0.3.52
- Home: one-line summary with presence, temperatures, energy, cheap rate and today's forecast

## 0.3.51
- AC badge in each room's corner: blue cooling, red heating, spins while running

## 0.3.50
- Rooms: fuller AC controls — target temperature, fan speed, swing, preset, device extras

## 0.3.49
- Colour themes, Lock PC, HA storage; faster updates and a slimmer image

## 0.3.48
- Charging totals: price with the Energy Tracker's tariff history

## 0.3.47
- Vacuum cleaning settings, car charging totals, solar strings chart

## 0.3.46
- Doorbell: live view straight from go2rtc, reconnects when the doorbell drops; Last person removed

## 0.3.45
- Floor plan: every floor drawn the same height so the first and second floors fill their columns; text still the same size on all floors

## 0.3.44
- Home: battery tile shows the charge/discharge rate and kWh stored

## 0.3.43
- Home and Rooms: drop the "thermostat" note from the kitchen

## 0.3.42
- Steadier layout: fixed-width digits, reserved lines so live values never resize tiles, no pop on redraw; no line-end labels on charts; floor tags removed from Home

## 0.3.41
- Home: toilet light gets its own icon

## 0.3.40
- Home: lights, AC and TV as icon-only buttons on the room tiles

## 0.3.39
- Home: heat pump COP to two decimal places

## 0.3.38
- Home: washer and dishwasher status as full-width rows that wrap instead of being cut off

## 0.3.37
- Floor plan: temperature in narrow rooms such as the hall, shrunk to fit

## 0.3.36
- Floor plan: same scale and text sizes on every floor; temperatures centred in each room's main part

## 0.3.35
- Vacuum map: load each new picture in the background so the map stops blinking

## 0.3.34
- Dishwasher: pick the programme and extras on the Devices card, Auto by default

## 0.3.33
- Heat pump heating/hot water lamps, weather over the roof, house drawn below zero on Power today, car keeps its last known state; Panda Tray 1.1.0

## 0.3.32
- Home: landings and hallway in the middle column so rooms line up floor to floor

## 0.3.31
- Living room FP300, 1F landing and hallway rooms, area-based sensors, dishwasher

## 0.3.30
- Home: battery card without the electricity rate; doorbell last person includes rings

## 0.3.29
- New car drawing, more colour and motion, bottom page bar on phones

## 0.3.28
- Tank chart back, mirrored battery line, fuller Charge now? card

## 0.3.27
- Faster updates and a tidier dashboard

## 0.3.26
- Energy: drop the end-of-line labels on Power today (legend covers it)

## 0.3.25
- Home: COP moves to its own card under the front door

## 0.3.24
- Home: heat pump COP from the Energy Tracker add-on

## 0.3.23
- Heat pump: running/resting from a threshold, standby draw shown

## 0.3.22
- Home: Shortcuts replace people tile; tariffs saved on the dashboard stick

## 0.3.21
- Car view: Tesla Fleet + Bluetooth bridge, top-down car with tyres and controls

## 0.3.20
- Doorbell: newer picture, refresh button, quicker live view

## 0.3.19
- Plan: drop the presence outline so lit rooms match the temperature plan

## 0.3.18
- Vacuum: per-floor Dreame maps and the robot's real position on the plan

## 0.3.17
- Plan: keep room names inside the walls; stop highlighted rooms looking bigger

## 0.3.16
- Robot vacuum on the floor plan (Dreame Vacuum integration)

## 0.3.15
- Merge Plan into Climate as a new Rooms view

## 0.3.14
- Tidy header and room controls; fix plan AC positions

## 0.3.13
- Add a floor plan view

## 0.3.12
- Energy: drop payback and money panels; AC buttons in room tiles

## 0.3.11
- Doorbell live view: wait for the ~20 s start-up

## 0.3.10
- Doorbell: show the event picture, fall back from the camera picture

## 0.3.9
- Doorbell: start the Eufy P2P stream for live view; battery time left

## 0.3.8
- Edit the tariff on the dashboard; TVs and washer in their rooms; drop NAS

## 0.3.7
- Fix invisible doorbell overlay blocking the whole dashboard

## 0.3.6
- Add the Eufy doorbell

## 0.3.5
- Reddit-style features, editable tariff, motion and header fixes

## 0.3.4
- Fix add-on image: build from nginx, not the Supervisor's base image

## 0.3.3
- Use Sigenergy hourly data for the months before HA

## 0.3.2
- Count only post-install days in the install month

## 0.3.1
- Merge the energy tracker CSV correctly

## 0.3.0
- Renamed to Panda Dashboard (add-on slug `panda_dashboard`).

## 0.2.0
- Personal settings now load from `config.js` in the add-on's config folder; the repo ships an example config and a demo with generic names.

## 0.1.1
- Package the dashboard as a Home Assistant add-on

## 0.1.0
- First release as a Home Assistant add-on: Home, Energy, Climate and Devices views,
  live SigenStor energy flows, time-of-use costs and payback tracking.
