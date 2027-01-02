/*
 * Panda Dashboard — example configuration
 *
 * This file ships with the repo and matches the demo snapshot. Don't put your own
 * settings here: copy this file to config.js in the add-on's config folder
 * (\\homeassistant.local\app_configs\<id>_panda_dashboard\) and edit that copy.
 * It loads after this one and replaces it, and updates never overwrite it.
 */
window.HD = window.HD || {};

HD.config = {
  title: 'Panda Dashboard',
  // Leave blank when the dashboard is served by Home Assistant itself
  // (/config/www/panda-dashboard → http://homeassistant.local:8123/local/panda-dashboard/).
  // Set it when you host the dashboard elsewhere (NAS / Docker) — see README.
  haUrl: '',

  // Default look for screens where nobody has picked one in Settings (each screen keeps its own choice):
  // mode auto | dark | light · palette slate | midnight | ocean | forest | plum | ember | graphite · accent any colour
  // theme: { mode: 'auto', palette: 'slate', accent: '' },

  // Target the heating is balanced around. Room tiles are tinted cooler/warmer than this.
  comfortTarget: 22,
  comfortBand: 1,          // ± °C band around the target on Rooms → Last 24 hours

  // Who can use the buttons and Settings: person ids (matched through the person's
  // Home Assistant user), user names or user ids. Everyone else signed into Home Assistant
  // sees the dashboard view only. Leave it out to let Home Assistant administrators control it.
  // controlBy: ['person.alex'],

  // The first person's name is used in the Home greeting
  people: [
    { id: 'person.alex', name: 'Alex' },
    { id: 'person.sam', name: 'Sam' },
  ],

  weather: 'weather.forecast_home',
  // Grid carbon intensity on the Energy page (GB only): the first half of your postcode.
  // Fetched from api.carbonintensity.org.uk; only the postcode district is sent.
  carbon: { postcode: 'RG1' },
  sun: { state: 'sun.sun', rising: 'sensor.sun_next_rising', setting: 'sensor.sun_next_setting' },

  // ── The house, top floor first. Drawn as a cross-section on the Home view. ──
  floors: [
    {
      name: 'Second floor', short: '2F',
      rooms: [
        { name: 'Bedroom 2', temp: 'sensor.ewelink_snzb_02p_temperature', hum: 'sensor.ewelink_snzb_02p_humidity',
          climate: 'climate.bedroom_2_ac', acTarget: 'input_number.bedroom_2_ac_target' },
        { name: 'Upstairs', slim: true, temp: 'sensor.extra_temperature', hum: 'sensor.extra_humidity',
          light: 'switch.2f_landing', lightName: 'Landing', motion: 'binary_sensor.2f_hallway_motion_sensor_occupancy',
          socket: 'switch.sonoff_s60zbtpg_2' },
        // A room can name a Home Assistant area instead of sensors: the first temperature and
        // humidity sensors in that area are used, so a new sensor only needs putting in the area.
        { name: 'Bedroom 3', area: ['Bedroom 3'] },
      ],
    },
    {
      name: 'First floor', short: '1F',
      rooms: [
        { name: 'Bedroom 1', temp: 'sensor.1f_bedroom_temperature', hum: 'sensor.1f_bedroom_humidity' },
        // lux: a light-level sensor, shown on the room tile
        { name: 'Living room', temp: 'sensor.livingroomsensor_temperature', hum: 'sensor.livingroomsensor_humidity',
          lux: 'sensor.livingroomsensor_illuminance',
          climate: 'climate.living_room', acTarget: 'input_number.living_room_ac_target', light: 'switch.living_room_light_switch', lightName: 'Main light',
          tv: 'media_player.living_room_tv',
          motion: 'binary_sensor.living_room_livingroomsensor_occupancy',
          // Sleep mode: an input_boolean the motion-light automation checks (see DOCS.md)
          sleep: 'input_boolean.living_room_sleep_mode',
          socket: 'switch.sonoff_s60zbtpg' },
        // slim: a narrower tile in the house drawing (landings, hallways)
        { name: '1F landing', slim: true, temp: 'sensor.ewelink_snzb_02p_temperature_2', hum: 'sensor.ewelink_snzb_02p_humidity_2',
          light: 'switch.1f_landing', lightName: 'Landing', motion: 'binary_sensor.1f_motion_sensor_occupancy' },
      ],
    },
    {
      name: 'Ground floor', short: 'GF',
      rooms: [
        { name: 'Office', temp: 'sensor.office_temp_humidity_temperature', hum: 'sensor.office_temp_humidity_humidity',
          // acTarget: room target kept by the HA automation "AC - follow room sensors" (see DOCS.md);
          // the AC stepper then sets this instead of the unit's own setpoint
          climate: 'climate.office', acTarget: 'input_number.office_ac_target', light: 'switch.office_light', lightName: 'Light',
          tv: 'media_player.office_tv',
          motion: 'binary_sensor.office_motion_detector_occupancy',
          // Motion off: an input_boolean the office motion-light automation checks (see DOCS.md "Room motion off")
          motionOff: 'input_boolean.office_motion_disabled',
          // PC power button: wakes the PC when off, shuts it down (after a confirm) when on.
          // On/off comes from the HASS.Agent entity (state, else shutdown), which is unavailable while the PC is off.
          pc: { name: 'PC', wake: 'button.wake_on_lan_pc', shutdown: 'button.pandapc_shutdown_pc' },
          // Smart radiator valve (ZHA SONOFF TRVZB): chip with the target, tap for a stepper and Off/Heat.
          // Battery and external-sensor entities are found from the id; { climate, battery, external, externalSwitch } overrides.
          // Day/night schedule helpers (input_number.<p>_day_target etc., see DOCS.md) show in the dialog when they exist.
          trv: 'climate.office_trv_thermostat' },
        { name: 'Kitchen', temp: 'sensor.temp_humidity_kitchen_temperature', hum: 'sensor.temp_humidity_kitchen_humidity',
          washer: 'sensor.washing_machine_machine_state', washerDone: 'sensor.washing_machine_completion_time' },
        { name: 'Hallway', slim: true, area: ['Hallway'],
          light: 'switch.entrance_light', lightName: 'Entrance',
          extraLights: [{ id: 'switch.ground_floor_toilet', name: 'Toilet' }],
          motion: 'binary_sensor.downstair_corridor_motion_sensor_occupancy' },
      ],
    },
  ],

  // ── Garage: a small building beside the house on Home (unheated, so kept out of the house
  // average, room balance and damp watch). Remove the block to hide it.
  garage: {
    name: 'Garage',
    temp: 'sensor.garage_temperature', hum: 'sensor.garage_humidity',
    frostBelow: 3,      // Attention item at or below this °C (false = off)
    dampAbove: false,   // e.g. 85: Attention item at or above this % humidity
  },

  // ── Energy: SigenStor EC 6.0 SP (Sigenergy Modbus integration) ──
  // Sign conventions as reported by the integration:
  //   battery_power  + charging   − discharging
  //   grid_active    + importing  − exporting
  energy: {
    pvPower: 'sensor.sigen_plant_pv_power',
    pv1Power: 'sensor.sigen_inverter_pv1_power',          // roof strings
    pv2Power: 'sensor.sigen_inverter_pv2_power',          // ground mount (Tigo, MPPT 2)
    // Panel rating of each string, kWp (optional): the Devices page then compares strings per kWp.
    // Each string's energy is read from its accumulated-energy counter, found from the power
    // entity's name (…_pv1_power → …_pv1_accumulated_energy); set pv1Energy / pv2Energy if not.
    pv1Kwp: 2.82,                                          // 6 × 470 W
    pv2Kwp: 1.62,                                          // 3 × 540 W
    loadPower: 'sensor.sigen_plant_total_load_power',   // recorded twin of plant_consumed_power
    batteryPower: 'sensor.sigen_inverter_battery_power',   // recorded twin of plant_battery_power; + charging
    // inverterPower: 'sensor.sigen_inverter_active_power',   // inverter output, for "Discharging at"; found from batteryPower's name
    gridPower: 'sensor.sigen_plant_grid_active_power',
    soc: 'sensor.sigen_plant_battery_state_of_charge',
    soh: 'sensor.sigen_plant_battery_state_of_health',
    capacity: 'sensor.sigen_plant_rated_energy_capacity',  // kWh; or batteryKwh: 27.1
    // shortAlert: 1,                                        // £ likely to be bought at the day rate before Home warns (false = off)
    // What the battery really gives, measured at the battery. Without these: the rated capacity, and
    // nothing once the charge reads 0%.
    // usableKwh: 26,                                        // from 100% down to 0%
    // belowZeroKwh: 0.5,                                    // after it reads 0% (with a 0% discharge cut-off)
    // batteryReserve: 5,                                    // % the battery plan keeps back (discharge cut-off)
    cellTemp: 'sensor.sigen_plant_ess_average_cell_temperature',
    inverterTemp: 'sensor.sigen_inverter_pcs_internal_temperature',
    emsMode: 'sensor.sigen_plant_ems_work_mode',
    gridStatus: 'sensor.sigen_plant_grid_connection_status',
    // today counters (reset at midnight)
    pvToday: 'sensor.sigen_plant_daily_pv_energy',
    loadToday: 'sensor.sigen_plant_daily_load_consumption',
    importToday: 'sensor.sigen_plant_daily_grid_import_energy',
    exportToday: 'sensor.sigen_plant_daily_grid_export_energy',
    // lifetime counters (long-term statistics, used for daily history and costs)
    totals: {
      import: 'sensor.sigen_plant_total_imported_energy',
      export: 'sensor.sigen_plant_total_exported_energy',
      pv: 'sensor.sigen_plant_total_pv_generation',
      load: 'sensor.sigen_plant_total_load_consumption',
      charge: 'sensor.sigen_plant_total_charged_energy_of_the_ess',
      discharge: 'sensor.sigen_plant_total_discharged_energy_of_the_ess',
      heatPump: 'sensor.heat_pump_energy',
      ev: 'sensor.tesla_wall_connector_energy',
    },
    alarms: [
      'sensor.sigen_plant_general_alarm_1', 'sensor.sigen_plant_general_alarm_2', 'sensor.sigen_plant_general_alarm_3',
      'sensor.sigen_plant_general_alarm_4', 'sensor.sigen_plant_general_alarm_5', 'sensor.sigen_plant_general_alarm_6',
      'sensor.sigen_inverter_alarm_1', 'sensor.sigen_inverter_alarm_2', 'sensor.sigen_inverter_alarm_3',
      'sensor.sigen_inverter_alarm_4', 'sensor.sigen_inverter_alarm_5',
    ],
  },

  // Solar forecast on the Energy page and in the battery plan, from Open-Meteo. It's sent your
  // home's place, rounded to about 1 km. azimuth: 0 south, -90 east, 90 west; tilt from flat.
  solarForecast: {
    strings: [
      { name: 'Roof', energy: 'sensor.sigen_inverter_pv1_accumulated_energy', kwp: 4.7, tilt: 35, azimuth: 0 },
      { name: 'Ground mount', energy: 'sensor.sigen_inverter_pv2_accumulated_energy', kwp: 1.62, tilt: 35, azimuth: 0 },
    ],
  },

  // The NAS card on Devices finds a Synology by itself; nas: false hides it, or set
  // nas: { name, id, warm: 65, hot: 75, driveWarm: 50, driveHot: 60 } (°C).

  heatPump: {
    power: 'sensor.heat_pump_power_kw',
    // subtract: ['sensor.wall_connector_power'],   // other loads measured on the same circuit as
    //                                              // power (e.g. an EV charger on a SigenStor smart-load port)
    energyToday: 'sensor.heat_pump_energy_today',
    // Energy → Heat pump cycling: hourly kWh from this counter (default energy.totals.heatPump);
    // a run of shortRun minutes or less followed by a restart within shortRest minutes counts as a
    // short cycle (a short run then a long rest doesn't). Runs come from the compressor's
    // on/off history when Home Assistant has `compressor` (default binary_sensor.heat_pump_compressor,
    // false = off), otherwise from power's 5-minute statistics. cyclesPower: a power sensor (W or kW)
    // for this card's trace instead of power, e.g. the heat pump's own reading on a shared circuit.
    // energy: 'sensor.heat_pump_energy', shortRun: 20, shortRest: 15,
    // compressor: 'binary_sensor.heat_pump_compressor', cyclesPower: 'sensor.heat_pump_power',
    tankTemp: 'sensor.hot_water_tank_temperature',
    legionella: 'binary_sensor.legionella_cycle',
    waterHeater: 'water_heater.heat_pump',
    climate: 'climate.heat_pump_indoor1',
    // Primary water pressure on the Home heat pump card, with Attention items outside the range (bar)
    // pressure: 'sensor.heat_pump_water_pressure', pressureLow: 1.0, pressureCritical: 0.7, pressureHigh: 2.5,
    // pressureSettleMin: 2,  // low/critical only with the water pump off this long (it reads ~0.6 bar lower running)
    // Gas comparison on Home's COP card (replaces the Design figure): gas unit rate in £/kWh inc. VAT
    // and the boiler efficiency you'd compare against. Breakeven COP = electricity rate × efficiency ÷ gas rate.
    gas: { rate: 0.0653, efficiency: 0.9 },
  },

  ev: {
    name: 'EV',
    status: 'sensor.tesla_wall_connector_status',
    connected: 'binary_sensor.tesla_wall_connector_vehicle_connected',
    charging: 'binary_sensor.tesla_wall_connector_contactor_closed',
    power: 'sensor.tesla_wall_connector_total_power',
    session: 'sensor.tesla_wall_connector_session_energy',
    lifetime: 'sensor.tesla_wall_connector_energy',
    voltage: 'sensor.tesla_wall_connector_grid_voltage',
    batteryKwh: 75,              // usable pack size, for "kWh to full" estimates and Car → Efficiency
    // chargeLoss: 0.1,          // share lost between the wall and the battery, for Car → Efficiency
    // chargeStop: '05:45',      // when an automation stops home charging: the time-to-full line then
                                 // also says how full the car will be by then
    // chargerSince: '2025-01-07',  // when the Wall Connector went in: charging from before Home Assistant
                                    // recorded it is then priced at each day's cheap rate (Car → Charging totals)
    // chargedIn: { '2026-01': 240 },  // a month's total charged (kWh, e.g. from the Tesla app) for months
                                       // Home Assistant only partly recorded: the rest moves out of
                                       // "before records" into that year (Car → Charging totals)
    // guest: { who: 'sensor.car_on_charger', energy: 'sensor.guest_car_charging_energy' },  // other people's
                                       // cars on the charger (these names are the default; false turns it off). See DOCS
    tyreTarget: 42,              // recommended tyre pressure, psi (low warning 3 psi under)
    // Car → Versus petrol: what the odometer's miles would have cost in fuel in a petrol car,
    // against the lifetime charging cost. mpg is UK mpg (real-world, not the official figure);
    // petrolPence is the average price per litre over the period. since: when the EV arrived;
    // startMiles: the odometer then (0 for a new car). Remove the block to hide the panel.
    compare: { name: 'Petrol car', mpg: 40, petrolPence: 145, since: '2025-01-01', startMiles: 0 },
    colour: '#5f7fa8',           // paint colour for the car drawing on the Car page (any CSS colour)
    // Show Tesla's own pictures of the car (rendered live by Tesla's configurator from its option
    // codes, swipe between views) instead of the drawing. Falls back to the drawing if Tesla
    // returns nothing. options: model trim, paint, wheels, interior. views: 3qtr side rear front interior
    // render: { options: '$MTY62,$PN01,$WY19P,$IPB10', views: ['3qtr', 'side', 'rear'] },
    // The car itself: each key uses the first source that has it available, so the
    // Bluetooth bridge wins when the car's on the driveway and Tesla Fleet covers the rest.
    car: {
      sources: [
      { name: 'Bluetooth',            // ESPHome Tesla BLE bridge on the driveway: local, free, only in range
        soc: 'sensor.espteslasolar_battery', range: 'sensor.espteslasolar_range', limit: 'number.espteslasolar_charging_limit',
        asleep: 'binary_sensor.espteslasolar_asleep', charging: 'sensor.espteslasolar_charging', chargerPower: 'sensor.espteslasolar_charger_power',
        cable: 'binary_sensor.espteslasolar_charger', locked: 'lock.espteslasolar_doors', sentry: 'switch.espteslasolar_sentry_mode',
        windows: 'cover.espteslasolar_windows', frunk: 'cover.espteslasolar_frunk', trunk: 'cover.espteslasolar_trunk',
        chargePort: 'cover.espteslasolar_charge_port_door', climate: 'climate.espteslasolar_climate', flash: 'button.espteslasolar_flash_lights',
        outsideTemp: 'sensor.espteslasolar_outside_temperature', odometer: 'sensor.espteslasolar_odometer',
        doorFl: 'binary_sensor.espteslasolar_door_driver_front', doorFr: 'binary_sensor.espteslasolar_door_passenger_front',
        doorRl: 'binary_sensor.espteslasolar_door_driver_rear', doorRr: 'binary_sensor.espteslasolar_door_passenger_rear',
        tpmsFl: 'sensor.espteslasolar_tpms_front_left', tpmsFr: 'sensor.espteslasolar_tpms_front_right',
        tpmsRl: 'sensor.espteslasolar_tpms_rear_left', tpmsRr: 'sensor.espteslasolar_tpms_rear_right' },
      { name: 'Tesla Fleet',          // cloud: anywhere, polled every 10 min while awake
        soc: 'sensor.model_y_battery_level', range: 'sensor.model_y_battery_range', limit: 'number.model_y_charge_limit',
        awake: 'binary_sensor.model_y_status', charging: 'sensor.model_y_charging', chargerPower: 'sensor.model_y_charger_power',
        cable: 'binary_sensor.model_y_charge_cable', locked: 'lock.model_y_lock', sentry: 'switch.model_y_sentry_mode',
        windows: 'cover.model_y_windows', frunk: 'cover.model_y_froot', trunk: 'cover.model_y_boot',
        chargePort: 'cover.model_y_charge_port_door', climate: 'climate.model_y_climate', flash: 'button.model_y_flash_lights',
        insideTemp: 'sensor.model_y_inside_temperature', outsideTemp: 'sensor.model_y_outside_temperature', odometer: 'sensor.model_y_odometer',
        location: 'device_tracker.model_y_location', update: 'update.model_y_update',
        doorFl: 'binary_sensor.model_y_front_driver_door', doorFr: 'binary_sensor.model_y_front_passenger_door',
        doorRl: 'binary_sensor.model_y_rear_driver_door', doorRr: 'binary_sensor.model_y_rear_passenger_door',
        tpmsFl: 'sensor.model_y_tyre_pressure_front_left', tpmsFr: 'sensor.model_y_tyre_pressure_front_right',
        tpmsRl: 'sensor.model_y_tyre_pressure_rear_left', tpmsRr: 'sensor.model_y_tyre_pressure_rear_right' },
      ],
    },
  },

  // ── Floor plan: one entry per floor, rooms as polygons in any units (the viewBox sets the scale).
  // kind: room | wet | store | stairs. `sensor` borrows temperature, humidity, AC and TV from the
  // room of that name above; `lights` toggle when the room is tapped; `occupancy` shows presence.
  floorplan: {
    floors: [
      {
        name: 'Ground floor', viewBox: '0 0 400 330',
        rooms: [
          { id: 'kitchen', name: 'Kitchen', sensor: 'Kitchen', points: '10,10 390,10 390,170 10,170' },
          { id: 'office', name: 'Office', sensor: 'Office', lights: ['switch.office_light'], occupancy: 'binary_sensor.office_motion_detector_occupancy', points: '10,170 230,170 230,310 10,310' },
          { id: 'hall', name: 'Hall', sensor: 'Hallway', lights: ['switch.entrance_light'], occupancy: 'binary_sensor.downstair_corridor_motion_sensor_occupancy', points: '230,170 310,170 310,310 230,310' },
          { id: 'wc', name: 'WC', kind: 'wet', lights: ['switch.ground_floor_toilet'], points: '310,170 390,170 390,310 310,310' },
        ],
        doorbell: { x: 270, y: 310 },
      },
      {
        name: 'First floor', viewBox: '0 0 400 330',
        rooms: [
          { id: 'living', name: 'Living room', sensor: 'Living room', lights: ['switch.living_room_light_switch'], points: '10,10 390,10 390,160 10,160' },
          { id: 'landing', name: 'Landing', sensor: '1F landing', lights: ['switch.1f_landing'], occupancy: 'binary_sensor.1f_motion_sensor_occupancy', points: '270,160 390,160 390,220 270,220' },
          { id: 'bed1', name: 'Bedroom 1', sensor: 'Bedroom 1', points: '10,160 270,160 270,220 390,220 390,310 10,310' },
        ],
      },
      {
        name: 'Second floor', viewBox: '0 0 400 330',
        rooms: [
          { id: 'up', name: 'Upstairs', sensor: 'Upstairs', points: '10,10 390,10 390,140 10,140' },
          { id: 'bath', name: 'Bathroom', kind: 'wet', points: '10,140 230,140 230,200 10,200' },
          { id: 'landing2', name: 'Landing', lights: ['switch.2f_landing'], occupancy: 'binary_sensor.2f_hallway_motion_sensor_occupancy', points: '230,140 390,140 390,200 230,200' },
          { id: 'bed2', name: 'Bedroom 2', sensor: 'Bedroom 2', points: '10,200 390,200 390,310 10,310' },
        ],
      },
    ],
  },

  // Robot vacuum (Dreame Vacuum integration). Everything is optional: the vacuum and its
  // map camera are found automatically, each Dreame map is matched to a floor by name
  // ("1F" ↔ "First floor") and its rooms to plan rooms by name ("Hallway" ↔ "Hall").
  // Fill in `maps`/`rooms` where names don't line up. Set vacuum: false to hide it.
  vacuum: {
    // entity: 'vacuum.my_dreame',
    // map: 'camera.my_dreame_map',
    // maps: { 'Downstairs': 'Ground floor' },                 // Dreame map → plan floor
    // rooms: { 'Downstairs': { 'Room 1': 'office', Garden: null } },   // Dreame room → plan room id
  },

  doorbell: {
    name: 'Front door',
    camera: 'camera.doorbell',
    image: 'image.doorbell_event_image',          // picture from the last ring or motion
    ringing: 'binary_sensor.doorbell_ringing',
    motion: 'binary_sensor.doorbell_motion_detected',
    person: 'binary_sensor.doorbell_person_detected',
    battery: 'sensor.doorbell_battery_percentage',
    charging: 'sensor.doorbell_charging_status',
    daysSinceCharge: 'sensor.doorbell_days_since_last_charging',
    streamService: 'eufy_security',               // integration that starts/stops the P2P stream
    guardMode: 'select.home_doorbell_guard_mode',
    baseConnected: 'binary_sensor.home_doorbell_connected',
    lowBattery: 20,                               // % — show a warning below this
    // Recent rings: a media folder a Home Assistant automation saves a picture into on each ring
    // (image.snapshot → /media/doorbell/ring_YYYYMMDD_HHMMSS.jpg; see DOCS). Shows the newest ringCount.
    // 'doorbell' if left out; false turns it off.
    snapshots: 'doorbell',
    ringCount: 6,
  },

  vpp: {
    inProgress: 'sensor.axle_event_in_progress',
    later: 'sensor.axle_event_later_today',
    tomorrow: 'sensor.axle_event_tomorrow',
    start: 'sensor.axle_start_time_friendly',
    end: 'sensor.axle_end_time_friendly',
  },


  // ── Shortcuts on the Home page ──
  // toggle: an entity to flip · press: a button entity · service + entities ('lights' = every room light)
  // icon: lightsoff | bulb | snow | flame | power | mute | lock … · tone: any CSS colour to override the tile's colour
  shortcuts: [
    { name: 'All lights off', icon: 'lightsoff', service: 'switch.turn_off', entities: 'lights', confirm: 'Turn off all lights?' },
    { name: 'All AC', icon: 'snow', toggle: 'input_boolean.ac_all_cool' },
    { name: 'Wake PC', icon: 'power', press: 'button.wake_on_lan_pc', confirm: 'Wake up the PC?' },
    { name: 'Lock PC', icon: 'lock', press: 'button.pc_lock' },
    { name: 'Mute PC', icon: 'mute', press: 'button.pc_mute' },
    { name: 'Shut down PC', icon: 'power', press: 'button.pandapc_shutdown_pc', confirm: 'Shut down the PC?', danger: true },
  ],
  devices: {
    // Smart plugs, with what each uses and costs. `total`, `month` or `today` is its kWh counter
    // (or name one with `energy`); its history comes from Home Assistant's statistics.
    plugs: [
      { name: 'Computer', switchSelect: 'select.sonoff_10026839a2_1', power: 'sensor.sonoff_10026839a2_power', today: 'sensor.sonoff_10026839a2_energy_day', month: 'sensor.sonoff_10026839a2_energy_month' },
      { name: 'Living room TV socket', switch: 'switch.sonoff_s60zbtpg', power: 'sensor.sonoff_s60zbtpg_power', total: 'sensor.sonoff_s60zbtpg_summation_delivered' },
      { name: 'Robot vacuum socket', switch: 'switch.robot_vacuum_plug', power: 'sensor.robot_vacuum_plug_power', total: 'sensor.robot_vacuum_plug_summation_delivered' },
      { name: '2F landing socket', switch: 'switch.sonoff_s60zbtpg_2', power: 'sensor.sonoff_s60zbtpg_power_2' },
      // guard: 'dryer' asks twice before cutting the power while the tumble dryer is drying
      { name: 'Tumble dryer', switch: 'switch.tumble_dryer_plug', power: 'sensor.tumble_dryer_plug_power', today: 'sensor.tumble_dryer_plug_energy_day', month: 'sensor.tumble_dryer_plug_energy_month', guard: 'dryer' },
    ],
    // Things that report their own electricity but aren't on a plug: { name, icon, energy }
    // since: 'YYYY-MM' (when it was first used) estimates the cost of use from before it was recorded
    appliances: [
      { name: 'Washing machine', icon: 'washer', energy: 'sensor.washing_machine_energy' },
    ],
    media: ['media_player.office_tv', 'media_player.living_room_tv'],
    washer: 'sensor.washing_machine_machine_state',
    vacuumPower: 'sensor.robot_vacuum_plug_power',
    washerDone: 'sensor.washing_machine_completion_time',
    backupLast: 'sensor.backup_last_successful_automatic_backup',
    backupNext: 'sensor.backup_next_scheduled_automatic_backup',
    // Battery-powered sensors: listed on Devices, and flagged on Home under 15%
    sensorBatteries: ['sensor.livingroomsensor_battery', 'sensor.ewelink_snzb_02p_battery', 'sensor.office_temp_humidity_battery', 'sensor.1f_motion_sensor_battery', 'sensor.garage_battery'],
  },

  // Washing machine via SmartThings (Samsung): a card on Devices with start / pause / stop and its
  // settings, and a chip on its room. Only state is needed; the other entities are found from it.
  // Controlling it needs Smart Control on at the machine. Remove this block if you don't have one.
  washer: {
    name: 'Washing machine', room: 'Kitchen',
    state: 'sensor.washing_machine_machine_state',
    // progress: 'sensor.washing_machine_progress', finish: 'sensor.washing_machine_completion_time',
    // doneAlertHours: 2,   // how long "finished: ready to unload" stays on Home
  },

  // Tumble dryer via ConnectLife (Hisense, Gorenje, ASKO…): a card on Devices with its checks (water
  // tank, filter, errors), start / pause / stop and settings, and a chip on its room. Only status is
  // needed; the other entities are found from it. Remove this block if you don't have one.
  dryer: {
    name: 'Tumble dryer', room: 'Kitchen',
    status: 'sensor.tumble_dryer_machine_status',
    // The smart plug it's on (optional): power now and this month's kWh on the card
    plug: { switch: 'switch.tumble_dryer_plug', power: 'sensor.tumble_dryer_plug_power', today: 'sensor.tumble_dryer_plug_energy_day', month: 'sensor.tumble_dryer_plug_energy_month' },
    // doneAlertHours: 2,   // how long "finished: ready to unload" stays on Home
  },

  // Dishwasher via Home Connect (Bosch, Siemens, Neff). Remove this block if you don't have one.
  dishwasher: {
    name: 'Dishwasher', room: 'Kitchen',
    state: 'sensor.dishwasher_operation_state', door: 'sensor.dishwasher_door',
    progress: 'sensor.dishwasher_programme_progress', finish: 'sensor.dishwasher_programme_finish_time',
    active: 'select.dishwasher_active_programme', selected: 'select.dishwasher_selected_programme',
    remoteStart: 'binary_sensor.dishwasher_remote_start', stop: 'button.dishwasher_stop_programme',
    saltLow: 'sensor.dishwasher_salt_nearly_empty', rinseLow: 'sensor.dishwasher_rinse_aid_nearly_empty',
    program: 'dishcare_dishwasher_program_eco_50',   // used only if the machine doesn't offer Auto; pick on the Devices card
  },

  // ── Week page: a Monday–Sunday timetable. Remove this block to hide the page. ──
  // Work blocks = each workday's start time + hours. Start times live in Home Assistant helpers
  // input_datetime.work_start_mon … _sun (time only) so every screen shows the same; without
  // them they're saved per screen. input_number.work_hours_<day> overrides hours if it exists.
  // Routine blocks are drawn from this list, never written to a calendar. Calendar events come
  // from every calendar.* entity (or the list below); any that overlap work get a clay ring.
  week: {
    // calendars: ['calendar.family', { id: 'calendar.work', name: 'Work' }],
    // hide: ['calendar.holidays'],                // with the default (every calendar)
    work: {
      hours: { mon: 8, tue: 8, wed: 8, thu: 8, fri: 8 }, // days not listed are off
      window: ['07:00', '19:00'],                        // flexible-hours window (hatched)
      start: '08:00',                                    // until a start time is set
      breakMins: 0,                                      // added to each day's end time
      // leave: '^annual leave\\b',                        // calendar events with this title remove that day's work (default; false = off)
    },
    // type: work | family | flex (dashed, "either day") | home | event. allDay: true → a chip.
    // every: 2, from: 'YYYY-MM-DD' → alternate weeks. doneWhen: an input_boolean that ticks it off this week.
    // cycle: ['A', 'B'] + from → the name rotates each week ('{}' in label is replaced); from = a date in an 'A' week.
    routine: [
      { day: 'sat', start: '09:00', end: '10:00', label: 'Swimming lesson', note: 'Leisure centre', type: 'family' },
      { day: 'sat', start: '16:00', end: '18:00', label: 'Visit family', note: 'Saturday or Sunday', type: 'flex', doneWhen: 'input_boolean.visit_done' },
      { day: 'sun', start: '11:00', end: '14:00', label: 'Visit family', note: 'If not done Saturday', type: 'flex', doneWhen: 'input_boolean.visit_done' },
      { day: 'sun', start: '19:30', end: '20:00', label: '{} bin out', cycle: ['Refuse', 'Recycling'], from: '2026-11-08', type: 'home' },
    ],
    // A block the evening before any calendar event matching `match` (a regular expression)
    dayBefore: [{ match: 'school trip|swimming gala', what: 'a school trip or gala', label: 'Pack the kit bag', start: '19:00', end: '19:30', type: 'home' }],
    markers: [{ at: '09:30', label: 'Stand-up' }], // dotted line on every day
  },

  // ── Live import prices from Home Assistant. When `rate` is available, import is priced
  // from it (now), its history (past) and planned slots (future), so extra cheap slots
  // such as E.ON Next Drive Smart's are priced as cheap. The tariff rows below still give
  // the standing charge and export, and cover anything before the sensor's history.
  // Leave out to use these defaults; set to null to price from the tariff rows only.
  // tariffLive: {
  //   rate: 'sensor.eon_import_rate_now',                        // GBP/kWh now
  //   slot: 'binary_sensor.eon_smart_slot_active',               // on during a cheap slot
  //   schedule: 'sensor.tesla_model_y_smart_charging_schedule',  // attribute schedule: [{start, end}]
  //   slotRate: 'input_number.eon_smart_slot_rate',              // GBP/kWh during a slot
  // },
  tariffName: '',          // e.g. 'Octopus Go' — shown on the Energy view
  // ── Tariffs. Add a row when a rate changes; rows apply from their date. ──
  tariffs: [
    { from: '2025-10-29', offPeak: 0.076, peak: 0.2666, offPeakStart: 0, offPeakEnd: 6, export: 0.165, standing: 0.60 },
    // Export fix ends Nov 2026; ~12p expected. Confirm the date and rate, then edit this row.
    { from: '2026-12-01', offPeak: 0.076, peak: 0.2666, offPeakStart: 0, offPeakEnd: 6, export: 0.12, standing: 0.60 },
  ],
};
