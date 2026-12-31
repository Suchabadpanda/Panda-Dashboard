/*
 * Demo mode: a snapshot of a real Home Assistant instance (solar, SigenStor
 * battery, heat pump, EV) on 18 Oct 2026 at 23:20, with names made generic.
 * Used when the dashboard isn't connected, and for the offline preview. Daily and temperature history are
 * the real long-term statistics; today's power curves are keyframes traced
 * from the real 5-minute statistics.
 */
window.HD = window.HD || {};

(function () {
  const SNAP = Date.parse('2026-10-18T23:20:00+01:00');
  const DAY0 = Date.parse('2026-10-18T00:00:00+01:00');

  // [entity_id, state, unit, friendly_name, device_class]
  const S = [
    ['person.alex', 'home', '', 'Alex'],
    ['person.sam', 'home', '', 'Sam'],
    ['sensor.alex_phone_battery_level', '100', '%', 'Alex’s phone battery', 'battery'],
    ['sensor.sam_phone_battery_level', '100', '%', 'Sam’s phone battery', 'battery'],
    ['sun.sun', 'below_horizon', '', 'Sun'],
    ['sensor.sun_next_rising', '2026-10-19T06:34:51+00:00', '', 'Sun Next rising', 'timestamp'],
    ['sensor.sun_next_setting', '2026-10-19T17:04:06+00:00', '', 'Sun Next setting', 'timestamp'],
    // rooms
    ['sensor.ewelink_snzb_02p_temperature', '20.4', '°C', 'Bedroom 2 Temperature', 'temperature'],
    ['sensor.ewelink_snzb_02p_humidity', '59.0', '%', 'Bedroom 2 Humidity', 'humidity'],
    ['sensor.extra_temperature', '21.7', '°C', 'Upstairs Temperature', 'temperature'],
    ['sensor.extra_humidity', '54.7', '%', 'Upstairs Humidity', 'humidity'],
    ['sensor.1f_bedroom_temperature', '20.8', '°C', '1F Bedroom Temperature', 'temperature'],
    ['sensor.1f_bedroom_humidity', '62.7', '%', '1F Bedroom Humidity', 'humidity'],
    ['sensor.ewelink_snzb_02p_temperature_2', '22.3', '°C', 'Living room Temperature', 'temperature'],
    ['sensor.ewelink_snzb_02p_humidity_2', '52.0', '%', 'Living room Humidity', 'humidity'],
    ['sensor.office_temp_humidity_temperature', '22.7', '°C', 'Office Temperature', 'temperature'],
    ['sensor.office_temp_humidity_humidity', '50.8', '%', 'Office Humidity', 'humidity'],
    ['sensor.temp_humidity_kitchen_temperature', '22.0', '°C', 'Kitchen Temperature', 'temperature'],
    ['sensor.temp_humidity_kitchen_humidity', '55.6', '%', 'Kitchen Humidity', 'humidity'],
    ['sensor.garage_temperature', '9.4', '°C', 'Garage Temperature', 'temperature'],
    ['sensor.garage_humidity', '71.0', '%', 'Garage Humidity', 'humidity'],
    ['sensor.garage_battery', '100', '%', 'Garage Battery', 'battery'],
    ['climate.bedroom_2_ac', 'off', '', 'Bedroom 2 AC'],
    ['climate.living_room', 'off', '', 'Living room'],
    ['climate.office', 'off', '', 'Office'],
    ['switch.2f_landing', 'off', '', '2F Landing'],
    ['switch.living_room_light_switch', 'off', '', 'Living room Light'],
    ['input_boolean.living_room_sleep_mode', 'off', '', 'Living room sleep mode'],
    ['input_boolean.office_motion_disabled', 'off', '', 'Office motion disabled'],
    ['switch.1f_landing', 'on', '', '1F Landing'],
    ['switch.office_light', 'on', '', 'Office Light'],
    ['switch.entrance_light', 'off', '', 'Entrance Light'],
    ['switch.ground_floor_toilet', 'off', '', 'Ground Floor Toilet'],
    ['switch.sonoff_s60zbtpg', 'on', '', 'Living Room TV Socket'],
    ['switch.sonoff_s60zbtpg_2', 'on', '', '2F Landing Socket'],
    ['sensor.washing_machine_energy', '412.6', 'kWh', 'Washing machine Energy', 'energy'],
    ['sensor.nas_temperature', '58', '°C', 'NAS Temperature', 'temperature'],
    ['sensor.nas_cpu_utilisation_total', '23', '%', 'NAS CPU utilisation total'],
    ['sensor.nas_memory_usage_real', '46', '%', 'NAS Memory usage'],
    ['sensor.nas_volume_1_status', 'normal', '', 'NAS Volume 1 Status'],
    ['sensor.nas_volume_1_used_space', '1.42', 'TB', 'NAS Volume 1 Used space', 'data_size'],
    ['sensor.nas_drive_1_status', 'normal', '', 'NAS Drive 1 Status'], ['sensor.nas_drive_1_temperature', '41', '°C', 'NAS Drive 1 Temperature', 'temperature'],
    ['sensor.nas_drive_2_status', 'normal', '', 'NAS Drive 2 Status'], ['sensor.nas_drive_2_temperature', '51', '°C', 'NAS Drive 2 Temperature', 'temperature'],
    ['sensor.nas_drive_3_status', 'not_use', '', 'NAS Drive 3 Status'], ['sensor.nas_drive_3_temperature', '36', '°C', 'NAS Drive 3 Temperature', 'temperature'],
    ['binary_sensor.nas_security_status', 'off', '', 'NAS Security status', 'safety'],
    ['update.home_assistant_operating_system_update', 'on', '', 'Home Assistant Operating System'],
    ['switch.robot_vacuum_plug', 'on', '', 'Robot Vacuum Socket'],
    ['select.sonoff_10026839a2_1', 'on', '', 'Computer'],
    ['binary_sensor.2f_hallway_motion_sensor_occupancy', 'off', '', '2F Hallway Motion Sensor', 'motion'],
    ['binary_sensor.1f_motion_sensor_occupancy', 'off', '', '1F Motion Sensor', 'motion'],
    ['binary_sensor.office_motion_detector_occupancy', 'on', '', 'Office Motion Detector Occupancy', 'occupancy'],
    ['binary_sensor.ground_floor_toilet_motion_sensor_occupancy', 'off', '', 'Ground Floor Toilet Occupancy', 'occupancy'],
    ['binary_sensor.downstair_corridor_motion_sensor_occupancy', 'off', '', 'Downstair Corridor Motion', 'motion'],
    ['sensor.sonoff_s60zbtpg_power', '0.0', 'W', 'Living Room TV Socket Power', 'power'],
    ['sensor.sonoff_s60zbtpg_power_2', '0.0', 'W', '2F Landing Socket Power', 'power'],
    ['sensor.robot_vacuum_plug_power', '0.0', 'W', 'Robot Vacuum Socket Power', 'power'],
    ['sensor.sonoff_s60zbtpg_summation_delivered', '18.02', 'kWh', 'Living Room TV Socket Summation delivered', 'energy'],
    ['sensor.robot_vacuum_plug_summation_delivered', '7.284', 'kWh', 'Robot Vacuum Socket Summation delivered', 'energy'],
    ['sensor.sonoff_10026839a2_power', '251.0', 'W', 'Computer Power', 'power'],
    ['sensor.sonoff_10026839a2_energy_day', '4.47', 'kWh', 'Computer Energy Day', 'energy'],
    ['sensor.sonoff_10026839a2_energy_month', '91.61', 'kWh', 'Computer Energy Month', 'energy'],
    // energy
    ['sensor.sigen_plant_pv_power', '0.0', 'kW', 'PV Power', 'power'],
    ['sensor.sigen_inverter_pv1_power', '0.0', 'kW', 'PV1 Power', 'power'],
    ['sensor.sigen_inverter_pv2_power', '0.0', 'kW', 'PV2 Power', 'power'],
    ['sensor.sigen_inverter_pv1_accumulated_energy', '3.13068', 'MWh', 'PV1 Accumulated energy', 'energy'],
    ['sensor.sigen_inverter_pv2_accumulated_energy', '0.55678', 'MWh', 'PV2 Accumulated energy', 'energy'],
    ['sensor.sigen_plant_total_load_power', '0.578', 'kW', 'Consumed Power', 'power'],
    ['sensor.sigen_inverter_battery_power', '-4.526', 'kW', 'Battery Power', 'power'],
    ['sensor.sigen_inverter_active_power', '4.271', 'kW', 'Active Power', 'power'],
    ['sensor.sigen_plant_grid_active_power', '-3.693', 'kW', 'Grid Active Power', 'power'],
    ['sensor.sigen_plant_battery_state_of_charge', '8.4', '%', 'Battery State of Charge', 'battery'],
    ['sensor.sigen_plant_battery_state_of_health', '100.0', '%', 'Battery State of Health', 'battery'],
    ['sensor.sigen_plant_rated_energy_capacity', '27.12', 'kWh', 'Rated Energy Capacity', 'energy'],
    ['sensor.sigen_plant_ess_average_cell_temperature', '25.0', '°C', 'ESS Average Cell Temperature', 'temperature'],
    ['sensor.sigen_inverter_pcs_internal_temperature', '41.2', '°C', 'PCS Internal Temperature', 'temperature'],
    ['sensor.sigen_plant_ems_work_mode', 'AI Mode', '', 'EMS Work Mode'],
    ['sensor.sigen_plant_grid_connection_status', 'On Grid', '', 'Grid Connection Status'],
    ['sensor.sigen_plant_daily_pv_energy', '11.44', 'kWh', 'Daily PV Energy', 'energy'],
    ['sensor.sigen_plant_daily_load_consumption', '29.78', 'kWh', 'Daily Load Consumption', 'energy'],
    ['sensor.sigen_plant_daily_grid_import_energy', '39.66', 'kWh', 'Daily Grid Import Energy', 'energy'],
    ['sensor.sigen_plant_daily_grid_export_energy', '18.17', 'kWh', 'Daily Grid Export Energy', 'energy'],
    ['sensor.sigen_plant_daily_battery_charge_energy', '30.86', 'kWh', 'Daily Battery Charge Energy', 'energy'],
    ['sensor.sigen_plant_daily_battery_discharge_energy', '27.70', 'kWh', 'Daily Battery Discharge Energy', 'energy'],
    ['sensor.sigen_plant_pv_previous_day_generation', '11.54', 'kWh', 'PV Previous Day Generation', 'energy'],
    ['sensor.sigen_plant_total_imported_energy', '10475.78', 'kWh', 'Total Imported Energy', 'energy'],
    ['sensor.sigen_plant_total_exported_energy', '4632.71', 'kWh', 'Total Exported Energy', 'energy'],
    ['sensor.sigen_plant_total_pv_generation', '4492.69', 'kWh', 'Total PV Generation', 'energy'],
    ...Array.from({ length: 6 }, (_, i) => [`sensor.sigen_plant_general_alarm_${i + 1}`, 'No Problem', '', `General Alarm ${i + 1}`]),
    ...Array.from({ length: 5 }, (_, i) => [`sensor.sigen_inverter_alarm_${i + 1}`, 'No Problem', '', `Inverter Alarm ${i + 1}`]),
    // heat pump
    ['sensor.heat_pump_power_kw', '0.01', 'kW', 'Heat pump power (kW)', 'power'],
    ['sensor.heat_pump_energy_today', '11.279', 'kWh', 'Heat pump energy today', 'energy'],
    ['sensor.hot_water_tank_temperature', '19', '°C', 'Hot water tank temperature', 'temperature'],
    ['binary_sensor.legionella_cycle', 'off', '', 'Legionella cycle', 'heat'],
    ['sensor.heat_pump_water_pressure', '1.6', 'bar', 'Heat pump water pressure', 'pressure'],
    ['binary_sensor.heat_pump_compressor', 'off', '', 'Heat pump compressor', 'running'],
    ['water_heater.heat_pump', 'off', '', 'Heat pump'],
    ['climate.heat_pump_indoor1', 'off', '', 'Heat pump INDOOR1'],
    // EV
    ['sensor.tesla_wall_connector_status', 'not_connected', '', 'Tesla Wall Connector Status', 'enum'],
    ['binary_sensor.tesla_wall_connector_vehicle_connected', 'off', '', 'Vehicle connected', 'plug'],
    ['binary_sensor.tesla_wall_connector_contactor_closed', 'off', '', 'Contactor closed', 'battery_charging'],
    ['sensor.tesla_wall_connector_total_power', '0.0006', 'kW', 'Total power', 'power'],
    ['sensor.tesla_wall_connector_session_energy', '22.7144', 'kWh', 'Session energy', 'energy'],
    ['sensor.tesla_wall_connector_energy', '2333.361', 'kWh', 'Lifetime energy', 'energy'],
    ['sensor.espteslasolar_battery', 'unavailable', '%', 'ESPTeslaSolar Battery'],
    ['sensor.espteslasolar_range', 'unavailable', 'km', 'ESPTeslaSolar Range'],
    ['sensor.tesla_wall_connector_handle_temperature', '9.7', '°C', 'Handle temperature', 'temperature'],
    ['sensor.tesla_wall_connector_grid_voltage', '243.4', 'V', 'Grid voltage', 'voltage'],
    // doorbell (Eufy S220 + HomeBase)
    ['camera.doorbell', 'idle', '', 'Doorbell'],
    ['image.doorbell_event_image', 'unknown', '', 'Doorbell Event Image'],
    ['binary_sensor.doorbell_ringing', 'off', '', 'Doorbell Ringing'],
    ['binary_sensor.doorbell_motion_detected', 'off', '', 'Doorbell Motion', 'motion'],
    ['binary_sensor.doorbell_person_detected', 'off', '', 'Doorbell Person', 'occupancy'],
    ['sensor.doorbell_person_name', 'No Person', '', 'Doorbell Person Name'],
    ['sensor.doorbell_battery_percentage', '79', '%', 'Doorbell Battery', 'battery'],
    ['sensor.doorbell_charging_status', 'Not Charging', '', 'Doorbell Charging Status'],
    ['sensor.doorbell_days_since_last_charging', '7', 'd', 'Doorbell Days Since Last Charging'],
    ['select.home_doorbell_guard_mode', 'Home', '', 'Guard Mode'],
    ['binary_sensor.home_doorbell_connected', 'on', '', 'HomeBase Connected'],
    // VPP
    ['sensor.axle_event_in_progress', 'off', '', 'Axle Event In Progress'],
    ['sensor.axle_event_later_today', 'off', '', 'Axle Event Later Today'],
    ['sensor.axle_event_tomorrow', 'off', '', 'Axle Event Tomorrow'],
    ['sensor.axle_start_time_friendly', 'unknown', '', 'Axle Start Time', 'timestamp'],
    ['sensor.axle_end_time_friendly', 'unknown', '', 'Axle End Time', 'timestamp'],
    ['sensor.axle_import_export', 'unknown', '', 'Axle Import / Export'],
    // devices
    ['media_player.office_tv', 'on', '', 'Office TV', 'tv'],
    ['media_player.living_room_tv', 'unavailable', '', 'Living room TV', 'tv'],
    // Samsung washing machine (SmartThings), part-way through a wash
    ['sensor.washing_machine_machine_state', 'run', '', 'Washing machine Machine state', 'enum'],
    ['sensor.washing_machine_job_state', 'rinse', '', 'Washing machine Job state', 'enum'],
    ['sensor.washing_machine_progress', '62', '%', 'Washing machine Progress'],
    ['select.washing_machine', 'run', '', 'Washing machine'],
    ['binary_sensor.washing_machine_remote_control', 'on', '', 'Washing machine Remote control'],
    ['binary_sensor.washing_machine_child_lock', 'off', '', 'Washing machine Child lock'],
    ['select.washing_machine_water_temperature', '40', '', 'Washing machine Water temperature'],
    ['select.washing_machine_spin_level', '1200', '', 'Washing machine Spin level'],
    ['number.washing_machine_rinse_cycles', '2', 'cycles', 'Washing machine Rinse cycles'],
    ['switch.washing_machine_bubble_soak', 'off', '', 'Washing machine Bubble soak'],
    // Aqara FP300 in the living room
    ['sensor.livingroomsensor_temperature', '22.9', '°C', 'LivingRoomSensor Temperature', 'temperature'],
    ['sensor.livingroomsensor_humidity', '53', '%', 'LivingRoomSensor Humidity', 'humidity'],
    ['sensor.livingroomsensor_illuminance', '51', 'lx', 'LivingRoomSensor Illuminance', 'illuminance'],
    ['binary_sensor.living_room_livingroomsensor_occupancy', 'on', '', 'Living room presence', 'occupancy'],
    ['sensor.livingroomsensor_battery', '100', '%', 'LivingRoomSensor Battery', 'battery'],
    ['sensor.ewelink_snzb_02p_battery', '100', '%', 'Bedroom 2 Temp/Humidity Battery', 'battery'],
    ['sensor.office_temp_humidity_battery', '62', '%', 'Office Temp/Humidity Battery', 'battery'],
    ['sensor.1f_motion_sensor_battery', '23', '%', '1F Motion Sensor Battery', 'battery'],
    // Tumble dryer (ConnectLife), part-way through Cotton, lint filter due a clean
    ['sensor.tumble_dryer_machine_status', 'running', '', 'Tumble dryer Machine status', 'enum'],
    ['sensor.tumble_dryer_current_program_phase', 'running', '', 'Tumble dryer Current program phase', 'enum'],
    ['sensor.tumble_dryer_remaining_time_of_selected_program', '47', 'min', 'Tumble dryer Remaining time'],
    ['sensor.tumble_dryer_selected_program_total_time', '128', 'min', 'Tumble dryer Selected program total time'],
    ['sensor.tumble_dryer_program_energy_estimate', '1450', 'Wh', 'Tumble dryer Program energy estimate', 'energy'],
    ['sensor.tumble_dryer_daily_energy', '0.9', 'kWh', 'Tumble dryer Daily energy', 'energy'],
    ['sensor.tumble_dryer_electricity_consumption', '0.9', 'kWh', 'Tumble dryer Electricity consumption', 'energy'],
    ['sensor.tumble_dryer_error_code', 'none', '', 'Tumble dryer Error code', 'enum'],
    ['binary_sensor.tumble_dryer_door', 'off', '', 'Tumble dryer Door', 'door'],
    ['binary_sensor.tumble_dryer_waterbox_full', 'off', '', 'Tumble dryer Waterbox full'],
    ['binary_sensor.tumble_dryer_clean_filter', 'on', '', 'Tumble dryer Clean filter'],
    ['select.tumble_dryer_selected_program', 'cotton', '', 'Tumble dryer Selected program'],
    ['select.tumble_dryer_drying_level', 'medium', '', 'Tumble dryer Drying level'],
    ['select.tumble_dryer_dry_time', 'wardrobe', '', 'Tumble dryer Dry time'],
    ['switch.tumble_dryer_anti_crease', 'on', '', 'Tumble dryer Anti-crease'],
    ['switch.tumble_dryer_natural_dry', 'off', '', 'Tumble dryer Natural dry'],
    ['switch.tumble_dryer_child_lock', 'off', '', 'Tumble dryer Child lock'],
    ['switch.tumble_dryer_drum_light', 'off', '', 'Tumble dryer Drum light'],
    ['switch.tumble_dryer_mute', 'off', '', 'Tumble dryer Mute'],
    ['button.tumble_dryer_start', 'unknown', '', 'Tumble dryer Start'],
    ['button.tumble_dryer_pause', 'unknown', '', 'Tumble dryer Pause'],
    ['button.tumble_dryer_stop', 'unknown', '', 'Tumble dryer Stop'],
    ['switch.tumble_dryer_plug', 'on', '', 'Tumble dryer plug'],
    ['sensor.tumble_dryer_plug_power', '2130', 'W', 'Tumble dryer plug Power', 'power'],
    ['sensor.tumble_dryer_plug_energy_day', '0.92', 'kWh', 'Tumble dryer plug Energy Day', 'energy'],
    ['sensor.tumble_dryer_plug_energy_month', '21.4', 'kWh', 'Tumble dryer plug Energy Month', 'energy'],
    // Bosch dishwasher (Home Connect), part-way through Eco 50
    ['sensor.dishwasher_operation_state', 'run', '', 'Dishwasher Operation state', 'enum'],
    ['sensor.dishwasher_door', 'closed', '', 'Dishwasher Door', 'enum'],
    ['sensor.dishwasher_programme_progress', '46', '%', 'Dishwasher Programme progress'],
    ['sensor.dishwasher_programme_finish_time', '2026-10-19T01:35:00+01:00', '', 'Dishwasher Programme finish time', 'timestamp'],
    ['select.dishwasher_active_programme', 'dishcare_dishwasher_program_eco_50', '', 'Dishwasher Active programme'],
    ['select.dishwasher_selected_programme', 'dishcare_dishwasher_program_eco_50', '', 'Dishwasher Selected programme'],
    ['binary_sensor.dishwasher_remote_start', 'on', '', 'Dishwasher Remote start'],
    ['sensor.dishwasher_rinse_aid_nearly_empty', 'present', '', 'Dishwasher Rinse aid nearly empty', 'enum'],
    ['sensor.dishwasher_rinse_aid_lack', 'off', '', 'Dishwasher Rinse aid lack', 'enum'],
    ['sensor.dishwasher_salt_nearly_empty', 'off', '', 'Dishwasher Salt nearly empty', 'enum'],
    ['sensor.dishwasher_salt_lack', 'off', '', 'Dishwasher Salt lack', 'enum'],
    ['sensor.dishwasher_machine_care_reminder', 'off', '', 'Dishwasher Machine care reminder', 'enum'],
    ['sensor.dishwasher_smart_filter_cleaning_reminder', 'present', '', 'Dishwasher Smart filter cleaning reminder', 'enum'],
    ['sensor.washing_machine_completion_time', '2026-10-18T23:58:00+01:00', '', 'Washing machine Completion time', 'timestamp'],
    ['button.wake_on_lan_pc', '2026-10-16T13:15:07+00:00', '', 'Wake on LAN PC'],
    ['button.pandapc_shutdown_pc', 'unknown', '', 'PANDAPC Shutdown_PC'],
    ['climate.office_trv_thermostat', 'heat', '', 'Office TRV Thermostat'],
    ['input_number.office_ac_target', '22', '°C', 'Office AC target'],
    ['input_number.living_room_ac_target', '22', '°C', 'Living room AC target'],
    ['input_number.bedroom_2_ac_target', '21', '°C', 'Bedroom 2 AC target'],
    ['sensor.office_trv_battery', '98', '%', 'Office TRV Battery', 'battery'],
    ['number.office_trv_external_temperature_sensor_value', '22.7', '°C', 'Office TRV External temperature sensor value', 'temperature'],
    ['switch.office_trv_external_temperature_sensor', 'on', '', 'Office TRV External temperature sensor'],
    ['input_boolean.office_trv_schedule', 'on', '', 'Office TRV schedule'],
    ['input_number.office_trv_day_target', '23', '°C', 'Office TRV day target'],
    ['input_number.office_trv_night_target', '18', '°C', 'Office TRV night target'],
    ['input_datetime.office_trv_day_start', '06:00:00', '', 'Office TRV day start'],
    ['input_datetime.office_trv_night_start', '22:00:00', '', 'Office TRV night start'],
    ['input_boolean.ac_all_cool', 'off', '', 'AC Quick Cool'],
    ['button.pc_lock', 'unknown', '', 'PC Lock'],
    ['button.pc_mute', 'unknown', '', 'PC Mute'],
    ['sensor.backup_last_successful_automatic_backup', '2026-10-18T03:04:08+00:00', '', 'Last successful automatic backup', 'timestamp'],
    ['sensor.backup_next_scheduled_automatic_backup', '2026-10-25T02:15:00+00:00', '', 'Next scheduled automatic backup', 'timestamp'],
  ];

  const WEATHER = { state: 'cloudy', attributes: { friendly_name: 'Forecast Home', temperature: 8.5, temperature_unit: '°C', humidity: 90, wind_speed: 12.05, wind_speed_unit: 'mph', cloud_coverage: 100, pressure: 1026.6 } };

  // Stand-in for the Dreame map picture: coloured rooms, the robot's path and the dock
  const DEMO_MAP = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
    <rect width="400" height="300" fill="#0f1720"/>
    <path d="M30 30h230v150H30z" fill="#4c7fd1"/><path d="M260 30h110v110H260z" fill="#e0a23d"/>
    <path d="M30 180h150v90H30z" fill="#4fae7d"/><path d="M180 180h60v90h-60z" fill="#b06ccc"/>
    <path d="M45 45h200M245 60H45M45 75h200M245 90H45M45 105h120" stroke="#fff" stroke-opacity=".55" stroke-width="2" fill="none"/>
    <circle cx="165" cy="105" r="9" fill="#fff"/><rect x="196" y="258" width="16" height="10" rx="2" fill="#9fb3c8"/></svg>`);

  function buildStates() {
    const states = {};
    const ts = new Date(SNAP).toISOString();
    S.forEach(([id, state, unit, name, dc]) => {
      const attributes = { friendly_name: name };
      if (unit) attributes.unit_of_measurement = unit;
      if (dc) attributes.device_class = dc;
      states[id] = { entity_id: id, state, attributes, last_changed: ts, last_updated: ts };
    });
    // Week page: calendars and the work start helpers
    const st = (id, state, attributes) => { states[id] = { entity_id: id, state, attributes, last_changed: ts, last_updated: ts }; };
    st('calendar.family', 'off', { friendly_name: 'Family' });
    st('calendar.work', 'off', { friendly_name: 'Work' });
    ['mon', 'tue', 'wed', 'thu'].forEach((d) => st(`input_datetime.work_start_${d}`, '08:00:00', { friendly_name: `Work start ${d}`, has_date: false, has_time: true }));
    st('input_boolean.visit_done', 'off', { friendly_name: 'Visit done' });
    states['weather.forecast_home'] = { entity_id: 'weather.forecast_home', ...WEATHER, last_changed: ts, last_updated: ts };
    // Tesla Fleet: the car parked away from home, asleep (made-up location)
    const car = (id, state, attributes = {}) => { states[id] = { entity_id: id, state, attributes, last_changed: ts, last_updated: ts }; };
    car('zone.home', 'zoning', { latitude: 51.5007, longitude: -0.1246, radius: 100 });
    car('device_tracker.model_y_location', 'not_home', { latitude: 51.5155, longitude: -0.0922, source_type: 'gps' });
    car('binary_sensor.model_y_status', 'off'); car('binary_sensor.model_y_charge_cable', 'off');
    car('sensor.model_y_battery_level', '89', { unit_of_measurement: '%' }); car('sensor.model_y_battery_range', '377.1', { unit_of_measurement: 'km' });
    car('number.model_y_charge_limit', '90', { unit_of_measurement: '%' }); car('sensor.model_y_charging', 'disconnected');
    car('sensor.model_y_charger_power', '0', { unit_of_measurement: 'kW' });
    car('lock.model_y_lock', 'locked'); car('switch.model_y_sentry_mode', 'off'); car('cover.model_y_windows', 'closed');
    car('cover.model_y_froot', 'closed'); car('cover.model_y_boot', 'closed'); car('cover.model_y_charge_port_door', 'closed');
    car('climate.model_y_climate', 'off', { current_temperature: 14.5, temperature: 21, min_temp: 15, max_temp: 28, target_temp_step: 0.5, hvac_modes: ['off', 'heat_cool'] }); car('button.model_y_flash_lights', 'unknown');
    // E.ON Next smart-charging plan (config.tariffLive): a slot on now (two back-to-back
    // halves), one inside the fixed cheap window and an extra one tomorrow evening
    const at = (dayOffset, hhmm) => { const d = new Date(SNAP); d.setDate(d.getDate() + dayOffset); const [h, m] = hhmm.split(':'); d.setHours(+h, +m, 0, 0); return d.toISOString(); };
    st('sensor.tesla_model_y_smart_charging_schedule', 'scheduled', { friendly_name: 'Tesla Model Y Smart charging schedule', schedule: [
      { start: at(0, '23:00'), end: at(0, '23:30'), type: 'SMART', energy_added_kwh: 3.6 },
      { start: at(0, '23:30'), end: at(1, '00:00'), type: 'SMART', energy_added_kwh: 3.6 },
      { start: at(1, '01:00'), end: at(1, '06:00'), type: 'SMART', energy_added_kwh: 28.4 },
      { start: at(1, '17:30'), end: at(1, '18:30'), type: 'SMART', energy_added_kwh: 6.9 },
    ] });
    st('input_number.eon_smart_slot_rate', '0.065', { friendly_name: 'E.ON smart slot rate', unit_of_measurement: 'GBP/kWh' });
    // Fleet's schedule sensors (disabled by default in HA): a charge is scheduled for tonight
    car('binary_sensor.model_y_scheduled_charging_pending', 'on'); car('binary_sensor.model_y_preconditioning_enabled', 'on');
    car('binary_sensor.model_y_preconditioning', 'off'); car('binary_sensor.model_y_battery_heater', 'off');
    car('sensor.model_y_inside_temperature', '14.5', { unit_of_measurement: '°C' }); car('sensor.model_y_outside_temperature', '12.5', { unit_of_measurement: '°C' });
    car('sensor.model_y_odometer', '41250', { unit_of_measurement: 'km' });
    car('update.model_y_update', 'off', { installed_version: '2026.38.3.1', latest_version: '2026.38.3.1' });
    ['front_driver', 'front_passenger', 'rear_driver', 'rear_passenger'].forEach((d) => car(`binary_sensor.model_y_${d}_door`, 'off'));
    [['front_left', 2.9], ['front_right', 2.9], ['rear_left', 2.75], ['rear_right', 2.9]].forEach(([w, v]) => car(`sensor.model_y_tyre_pressure_${w}`, String(v), { unit_of_measurement: 'bar' }));

    // AC units: the living room cooling, the others off (made-up settings)
    const ac = (id, state, extra) => {
      Object.assign(states[id].attributes, {
        hvac_modes: ['off', 'cool', 'heat', 'dry', 'fan_only', 'auto'], min_temp: 16, max_temp: 30, target_temp_step: 1,
        fan_modes: ['auto', 'silent', 'low', 'medium', 'high', 'turbo'], swing_modes: ['off', 'vertical', 'horizontal', 'both'],
        preset_modes: ['none', 'eco', 'boost', 'sleep'], temperature: 21, fan_mode: 'auto', swing_mode: 'off', preset_mode: 'none',
        hvac_action: 'off', ...extra });
      states[id].state = state;
    };
    ac('climate.living_room', 'cool', { temperature: 22, fan_mode: 'medium', swing_mode: 'vertical', hvac_action: 'cooling', current_temperature: 23 });
    ac('climate.office', 'off', { temperature: 20 });
    ['office', 'living_room', 'bedroom_2'].forEach((r) => Object.assign(states[`input_number.${r}_ac_target`].attributes, { min: 16, max: 30, step: 0.5, mode: 'box' }));
    ['day', 'night'].forEach((k) => Object.assign(states[`input_number.office_trv_${k}_target`].attributes, { min: 5, max: 30, step: 0.5, mode: 'box' }));
    // Office radiator valve (SONOFF TRVZB on ZHA), heating towards 23°
    Object.assign(states['climate.office_trv_thermostat'].attributes, { hvac_modes: ['off', 'heat'], min_temp: 4, max_temp: 35, temperature: 23, current_temperature: 22.7, hvac_action: 'heating' });
    ac('climate.bedroom_2_ac', 'off', { temperature: 19, swing_horizontal_modes: ['off', 'left', 'centre', 'right', 'wide'], swing_horizontal_mode: 'off', swing_modes: ['off', 'on'] });
    car('switch.living_room_display', 'on', { friendly_name: 'Living room Display' });
    car('switch.living_room_beeper', 'off', { friendly_name: 'Living room Beeper' });
    car('select.living_room_vane_position', 'auto', { friendly_name: 'Living room Vane position', options: ['auto', 'highest', 'high', 'middle', 'low', 'lowest', 'swing'] });

    // Dreame robot vacuum, part-way through cleaning the kitchen (room boxes and positions
    // are in the vacuum's millimetre coordinates, drawn the other way round to the plan)
    const VROOMS = { 'Ground floor': [{ id: 6, name: 'Kitchen' }, { id: 1, name: 'Office' }, { id: 2, name: 'Hallway' }, { id: 3, name: 'Bathroom' }, { id: 5, name: 'Garden' }] };
    states['vacuum.dreame_vacuum'] = { entity_id: 'vacuum.dreame_vacuum', state: 'cleaning', last_changed: ts, last_updated: ts,
      attributes: { friendly_name: 'Dreame vacuum', battery: 74, status: 'sweeping', current_segment: 6, active_segments: [6, 2],
        selected_map: 'Ground floor', rooms: VROOMS,
        cleaning_mode: 'Mopping after sweeping', suction_level: 'Standard', mop_pad_humidity: 'Moist', cleaning_route: 'Intensive',
        cleangenius: 'Routine cleaning', cleangenius_mode: 'Mop after vacuum' } };
    // Its settings, as the Dreame integration names them (live, as if it were paused)
    const vsel = (k, state, options) => { states[`select.dreame_vacuum_${k}`] = { entity_id: `select.dreame_vacuum_${k}`, state, last_changed: ts, last_updated: ts, attributes: { options } }; };
    // Washing machine option lists, as SmartThings gives them
    const wopt = (id, a) => { if (states[id]) Object.assign(states[id].attributes, a); };
    wopt('select.washing_machine', { options: ['stop', 'run', 'pause'] });
    wopt('select.washing_machine_water_temperature', { options: ['none', 'cold', '20', '30', '40', '60', '90'] });
    wopt('select.washing_machine_spin_level', { options: ['rinse_hold', 'no_spin', '400', '800', '1000', '1200', '1400'] });
    wopt('number.washing_machine_rinse_cycles', { min: 0, max: 5, step: 1 });
    // Tumble dryer option lists, as ConnectLife gives them
    wopt('select.tumble_dryer_selected_program', { options: ['auto', 'allergy_care', 'refresh', 'sportswear', 'towels', 'time', 'cotton', 'baby_care', 'synthetic', 'wool', 'delicates', 'quick_30', 'shirts', 'bedding', 'down', 'eco'] });
    wopt('select.tumble_dryer_drying_level', { options: ['low', 'medium', 'high'] });
    wopt('select.tumble_dryer_dry_time', { options: ['wardrobe', 'pre-ironing', 'extra_dry'] });
    // Parts and cleaning reminders (% of life left, cleaning hours or days left, reset buttons)
    [['main_brush', 55, 167, 'h'], ['side_brush', 33, 67, 'h'], ['filter', 8, 12, 'h'], ['sensor_dirty', 0, 0, 'h', 'sensor'],
      ['wheel_dirty', 62, 19, 'd', 'wheel'], ['scale_inhibitor', 85, 933, 'd']].forEach(([k, left, t, u, r]) => {
      const add = (id, state, attributes) => { states[id] = { entity_id: id, state: String(state), last_changed: ts, last_updated: ts, attributes }; };
      add(`sensor.dreame_vacuum_${k}_left`, left, { unit_of_measurement: '%' });
      add(`sensor.dreame_vacuum_${k}_time_left`, t, { unit_of_measurement: u, device_class: 'duration' });
      add(`button.dreame_vacuum_reset_${r || k}`, 'unknown', {});
    });
    vsel('cleaning_mode', 'mopping_after_sweeping', ['sweeping', 'mopping', 'sweeping_and_mopping', 'mopping_after_sweeping']);
    vsel('cleangenius', 'routine_cleaning', ['off', 'routine_cleaning', 'deep_cleaning']);
    vsel('cleangenius_mode', 'mop_after_vacuum', ['vacuum_and_mop', 'mop_after_vacuum']);
    vsel('suction_level', 'standard', ['quiet', 'standard', 'strong', 'turbo']);
    vsel('mop_pad_humidity', 'moist', ['slightly_dry', 'moist', 'wet']);
    vsel('cleaning_route', 'intensive', ['quick', 'standard', 'intensive', 'deep']);
    vsel('carpet_cleaning', 'adaptation', ['avoidance', 'adaptation', 'remove_mop', 'ignore', 'cross']);
    vsel('washing_mode', 'standard', ['light', 'standard', 'deep']);
    vsel('water_temperature', 'hot', ['normal', 'mild', 'warm', 'hot']);
    vsel('drying_time', '3h', ['2h', '3h', '4h']);
    vsel('auto_empty_mode', 'high_frequency', ['off', 'standard', 'high_frequency', 'low_frequency']);
    [['carpet_boost', 'on'], ['large_particles_boost', 'on'], ['mop_extend', 'on'], ['side_reach', 'on'], ['gap_cleaning_extension', 'on'],
      ['mopping_under_furnitures', 'on'], ['mopping_with_detergent', 'on'], ['smart_mop_washing', 'off'], ['auto_drying', 'on'], ['silent_drying', 'off'],
      ['self_clean', 'on'], ['stain_avoidance', 'off'], ['dnd', 'off']].forEach(([k, v]) => {
      states[`switch.dreame_vacuum_${k}`] = { entity_id: `switch.dreame_vacuum_${k}`, state: v, last_changed: ts, last_updated: ts, attributes: {} };
    });
    ['start_auto_empty', 'self_clean'].forEach((k) => { states[`button.dreame_vacuum_${k}`] = { entity_id: `button.dreame_vacuum_${k}`, state: 'unknown', last_changed: ts, last_updated: ts, attributes: {} }; });
    states['camera.dreame_vacuum_map'] = { entity_id: 'camera.dreame_vacuum_map', state: 'idle', last_changed: ts, last_updated: ts,
      attributes: { friendly_name: 'Dreame vacuum map', entity_picture: DEMO_MAP, vacuum_position: { x: 1700, y: 900, a: 90 }, charger_position: { x: -295, y: 350, a: 268 },
        rooms: { 1: { room_id: 1, name: 'Office', x0: 1650, y0: 3550, x1: 4100, y1: 6400 }, 2: { room_id: 2, name: 'Hallway', x0: 450, y0: 2750, x1: 2750, y1: 6600 },
          3: { room_id: 3, name: 'Bathroom', x0: -400, y0: 4500, x1: 600, y1: 6500 }, 6: { room_id: 6, name: 'Kitchen', x0: -650, y0: -3050, x1: 4150, y1: 3100 } } } };
    return states;
  }

  // ── Today's 5-minute curves, traced from the real statistics ──
  // [hh:mm, value] keyframes, linearly interpolated.
  const K = {
    'sensor.sigen_plant_pv_power': [['0:00', 0], ['7:35', 0], ['7:50', .5], ['8:30', 1.06], ['9:00', 1.36], ['9:30', 1.77], ['10:00', 2.0], ['10:30', 2.15], ['11:00', 2.23], ['11:30', 2.2], ['11:45', 1.6], ['12:00', 2.32], ['12:30', 2.12], ['13:00', 1.95], ['13:30', 1.68], ['14:00', 1.6], ['14:30', 1.25], ['15:00', .75], ['15:30', .45], ['16:00', .75], ['16:30', .68], ['17:00', .25], ['17:15', .05], ['18:00', .05], ['18:45', 0], ['23:20', 0]],
    'sensor.sigen_plant_total_load_power': [['0:00', .7], ['0:15', 2.0], ['0:30', 1.2], ['1:00', .77], ['1:15', 2.7], ['1:40', 5.3], ['1:50', 6.3], ['2:10', 5.5], ['2:25', 3.4], ['3:00', 3.2], ['3:25', .5], ['3:40', 1.0], ['4:00', .3], ['4:45', .25], ['5:00', 1.1], ['5:45', 1.85], ['6:00', 1.3], ['6:10', .3], ['6:30', 1.7], ['6:55', .3], ['7:15', 1.4], ['7:30', .35], ['7:45', 1.6], ['8:15', 1.8], ['8:30', .35], ['8:45', .55], ['9:00', 1.6], ['9:15', 3.8], ['9:25', 5.3], ['9:35', 3.1], ['9:45', 1.0], ['10:00', .7], ['11:00', .6], ['11:30', .5], ['12:00', .3], ['12:30', .35], ['13:00', .6], ['13:30', .95], ['14:30', .85], ['15:00', .5], ['15:30', .3], ['16:00', .7], ['16:30', .5], ['16:50', 1.4], ['17:00', .6], ['17:30', 2.1], ['17:45', .5], ['18:15', 1.7], ['18:30', .5], ['19:00', .75], ['19:45', .7], ['20:00', 1.6], ['20:15', .6], ['20:40', 1.7], ['20:50', .65], ['21:15', 1.8], ['21:30', .55], ['22:00', .55], ['22:45', 1.6], ['23:00', .58], ['23:20', .58]],
    'sensor.sigen_inverter_battery_power': [['0:00', 6.15], ['0:05', 6.33], ['4:20', 6.33], ['4:25', 1.23], ['4:30', 0], ['5:55', 0], ['6:00', -1.7], ['6:05', -.4], ['6:30', -1.6], ['6:45', -.4], ['7:00', -1.8], ['7:30', -1.3], ['7:45', -.4], ['8:30', -2.7], ['8:45', -3.9], ['9:00', -2.4], ['9:15', -.5], ['9:25', .6], ['10:00', 1.5], ['11:00', 1.4], ['11:30', 1.7], ['12:00', 2.0], ['12:30', 1.8], ['12:45', .8], ['13:00', 0], ['16:00', -.6], ['16:30', -.8], ['16:45', -1.4], ['17:00', -.6], ['17:30', -2.1], ['17:45', -.5], ['18:15', -1.7], ['18:30', -1.0], ['19:30', -.85], ['20:00', -2.2], ['20:15', -4.5], ['20:40', -5.7], ['20:50', -4.6], ['21:10', -5.8], ['21:25', -4.5], ['22:00', -4.5], ['22:15', -5.6], ['22:25', -4.5], ['23:20', -4.5]],
    'sensor.sigen_plant_grid_active_power': [['0:00', 7.2], ['1:15', 9.3], ['1:40', 12.9], ['2:00', 11.5], ['2:20', 9.9], ['3:00', 9.7], ['3:25', 7.0], ['4:00', 6.9], ['4:20', 6.9], ['4:25', 1.5], ['4:30', .3], ['4:45', 1.5], ['5:45', 1.9], ['6:00', 0], ['13:15', 0], ['13:20', -1.86], ['13:45', -1.5], ['14:00', -1.2], ['14:15', -.6], ['14:45', -.7], ['15:00', -.3], ['16:00', -.2], ['16:10', 0], ['20:00', 0], ['20:05', -1.41], ['20:15', -3.68], ['23:20', -3.68]],
    'sensor.sigen_plant_battery_state_of_charge': [['0:00', 1.0], ['0:30', 13.1], ['1:00', 25.0], ['2:00', 48.5], ['3:00', 71.7], ['4:00', 94.8], ['4:25', 100], ['6:00', 100], ['6:30', 97.6], ['7:00', 94.4], ['7:30', 92.8], ['8:00', 90.8], ['8:30', 89.0], ['9:00', 86.2], ['9:30', 88.4], ['10:00', 90.9], ['10:30', 94.0], ['11:00', 96.6], ['11:30', 99.8], ['12:00', 100], ['15:30', 100], ['16:00', 98.3], ['16:30', 97.1], ['17:00', 95.5], ['17:30', 93.7], ['18:00', 91.1], ['18:30', 89.5], ['19:00', 87.4], ['19:30', 80.6], ['20:00', 71.0], ['20:30', 60.5], ['21:00', 51.7], ['21:30', 42.3], ['22:00', 33.4], ['22:30', 24.8], ['23:00', 16.0], ['23:20', 10.1]],
    'sensor.heat_pump_power_kw': [['0:00', .01], ['1:40', .01], ['1:45', .6], ['1:50', 1.55], ['2:00', 4.73], ['3:05', 5.45], ['3:10', 4.4], ['3:15', .01], ['3:25', .9], ['3:40', .01], ['4:45', .2], ['4:50', 1.18], ['5:30', 1.38], ['5:40', .01], ['5:55', 1.44], ['6:10', .01], ['6:40', 1.29], ['6:50', .01], ['7:00', 1.3], ['7:20', 1.4], ['7:30', .01], ['7:50', 1.31], ['8:15', 1.4], ['8:25', .01], ['15:50', .01], ['16:00', .92], ['16:10', .01], ['16:20', 1.53], ['16:30', .01], ['16:40', .82], ['16:55', 1.19], ['17:05', .01], ['20:00', .02], ['20:10', 1.3], ['20:20', .01], ['23:20', .01]],
    'sensor.tesla_wall_connector_total_power': [['0:00', 0], ['23:20', 0]],
  };

  const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  function interp(frames, min) {
    for (let i = 1; i < frames.length; i++) {
      const a = toMin(frames[i - 1][0]); const b = toMin(frames[i][0]);
      if (min <= b) { const t = b === a ? 1 : (min - a) / (b - a); return frames[i - 1][1] + t * (frames[i][1] - frames[i - 1][1]); }
    }
    return null;
  }
  function fiveMinute(id) {
    const fr = K[id]; if (!fr) return [];
    const out = [];
    for (let m = 0; m <= toMin('23:20'); m += 5) out.push({ start: DAY0 + m * 60000, end: DAY0 + (m + 5) * 60000, mean: +interp(fr, m).toFixed(3) });
    return out;
  }

  // ── Real daily kWh, 18 Sep → 18 Oct 2026 ──
  const D0 = Date.parse('2026-09-18T00:00:00+01:00');
  const DAILY = {
    'sensor.sigen_plant_total_load_consumption': [19.57, 21.3, 25.94, 20.87, 62.6, 29.43, 26.14, 20.83, 19.86, 44.75, 24.52, 22.09, 25.72, 23.19, 21.17, 19.51, 50.95, 21.18, 22.22, 26.12, 28.83, 22.6, 50.63, 28.77, 24.23, 20.25, 26.82, 22.62, 22.07, 50.96, 29.38],
    'sensor.sigen_plant_total_imported_energy': [30.27, 31.95, 32.66, 26.52, 65.15, 34, 31.88, 30.65, 26.89, 55.14, 31.15, 27.25, 31.4, 32.9, 31.03, 30.2, 57.39, 32.28, 31.47, 32.84, 35.62, 32.81, 58.87, 34.73, 32.87, 29.77, 31.39, 31.41, 33.48, 56.51, 39.66],
    'sensor.sigen_plant_total_exported_energy': [19.75, 17.91, 16.56, 21.58, 15.55, 15.15, 13.94, 15, 20.47, 16.91, 12.95, 15, 14.75, 19.46, 20.1, 17.92, 18.38, 16.89, 20.34, 8.92, 20.49, 14.51, 17.83, 13.92, 11.52, 16.86, 14.75, 12.94, 20.14, 16.35, 16.44],
    'sensor.sigen_plant_total_pv_generation': [11.11, 10.41, 14.86, 15.45, 15.8, 13.78, 11.73, 10.56, 15.39, 8.31, 11.02, 10.53, 10.92, 13.48, 14.29, 7.24, 10.89, 8.12, 11.2, 2.34, 14.63, 5.54, 11.46, 7.43, 3.18, 7.67, 11.17, 4.83, 9.57, 11.54, 11.45],
    'sensor.sigen_plant_total_charged_energy_of_the_ess': [26.54, 28.22, 27.64, 26.24, 28.87, 29.21, 28.57, 28.48, 25.6, 26.75, 27.08, 25.27, 28.59, 28.12, 26.89, 26.47, 28.01, 28.37, 27.06, 26.01, 29.02, 28.37, 28.78, 25.75, 26.13, 28.7, 30.48, 27.76, 30.95, 30.6, 30.86],
    'sensor.sigen_plant_total_discharged_energy_of_the_ess': [24.48, 25.05, 22.64, 26.73, 26.06, 26.02, 25.03, 23.1, 23.66, 24.95, 22.39, 24.57, 26.74, 24.39, 22.84, 26.45, 29.07, 26.03, 26.96, 25.87, 28.09, 27.13, 26.9, 26.29, 25.83, 28.36, 29.49, 27.08, 30.12, 29.86, 25.57],
    'sensor.heat_pump_energy': [1.57, 1.35, 6.56, .84, 2.64, .76, 4.46, 2.47, 3.1, 4.46, 5.03, 1.13, 3.36, 3.09, 2.46, 1.97, 5.9, 3.04, 3.4, 4.07, 7.36, 3.07, 7.6, 10.39, 6.17, 1.52, 3.67, 2.64, 3.81, 6.83, 11.96],
    'sensor.tesla_wall_connector_energy': [0, 0, 0, 0, 34.96, 0, 0, 0, 0, 24.91, 0, 0, 0, 0, 0, 0, 24.36, 0, 0, 0, 0, 0, 24.4, 0, 0, 0, 0, 0, 0, 22.71, 0],
  };

  // ── Real hourly room temperatures, last 24 h (00:00 → 22:00 local) ──
  const T0 = DAY0;
  const TEMPS = {
    'sensor.ewelink_snzb_02p_temperature': [20.5, 20.1, 19.9, 19.6, 19.6, 20, 20.4, 20.5, 20.6, 20.8, 20.8, 21, 21.1, 21.2, 21.1, 21, 21.2, 21.1, 21, 20.8, 21, 21.1, 20.8],
    'sensor.extra_temperature': [21.6, 21.5, 21.3, 21.2, 21, 21.3, 21.6, 21.7, 22, 22.2, 22.3, 22.1, 22, 22, 21.9, 21.9, 21.8, 21.6, 21.7, 21.7, 21.7, 21.8, 21.7],
    'sensor.1f_bedroom_temperature': [20.8, 20.6, 20.5, 20.3, 20.3, 21, 21.4, 21.6, 21.7, 21.7, 21.5, 21.4, 21.3, 21.1, 21, 21, 20.9, 20.9, 20.9, 20.9, 21.2, 21.3, 21],
    'sensor.ewelink_snzb_02p_temperature_2': [22.1, 21.9, 21.7, 21.6, 21.3, 21.7, 22.2, 22.3, 23.1, 24.5, 24.6, 24.3, 23.7, 23.8, 23.5, 22.9, 23, 23.5, 23.8, 23.5, 23.2, 23, 22.5],
    'sensor.office_temp_humidity_temperature': [22.9, 22.8, 22.9, 22.5, 21.5, 21.5, 21.7, 21.7, 21.9, 22.2, 22.5, 22.3, 22, 21.9, 22, 22.1, 22.3, 22.2, 22.4, 22.6, 22.8, 22.9, 22.9],
    'sensor.garage_temperature': [11.2, 10.9, 10.6, 10.3, 10.1, 9.9, 9.7, 9.6, 9.8, 10.4, 11.1, 11.8, 12.3, 12.6, 12.7, 12.5, 12.1, 11.6, 11.1, 10.7, 10.3, 10, 9.6],
    'sensor.temp_humidity_kitchen_temperature': [21.6, 21.5, 21.1, 21, 21.1, 21.5, 22, 22.2, 23, 24.3, 24, 23.3, 23, 22.6, 22.4, 22.3, 22.1, 21.9, 22.2, 22.2, 22.3, 22.6, 22.3],
    'sensor.hot_water_tank_temperature': [35.5, 37, 55.7, 64.8, 64.7, 64.3, 63.8, 63.4, 62.7, 61.9, 58.4, 54.1, 51.1, 48.3, 46.4, 44.7, 43, 46.7, 46.3, 34.7, 28.5, 28.2, 26.4],
  };

  // Hourly grid import/export derived from today's grid curve (for today's cost)
  function hourlyGrid(sign) {
    const pts = fiveMinute('sensor.sigen_plant_grid_active_power');
    const out = [];
    for (let h = 0; h < 24; h++) {
      const seg = pts.filter((p) => p.start >= DAY0 + h * 3600e3 && p.start < DAY0 + (h + 1) * 3600e3);
      if (!seg.length) break;
      const kwh = seg.reduce((a, p) => a + Math.max(0, sign * p.mean) * (5 / 60), 0);
      out.push({ start: DAY0 + h * 3600e3, end: DAY0 + (h + 1) * 3600e3, change: +kwh.toFixed(3) });
    }
    return out;
  }

  // Yesterday by the hour from its daily totals: import mostly in the cheap window, export over the solar hours
  function yesterdayGrid(id) {
    const v = DAILY[id][DAILY[id].length - 2]; const imp = id === HD.config.energy.totals.import; const out = [];
    for (let h = 0; h < 24; h++) {
      const w = imp ? (h < 6 ? 0.8 / 6 : 0.2 / 18) : (h >= 9 && h < 16 ? 1 / 7 : 0);
      out.push({ start: DAY0 - 864e5 + h * 3600e3, end: DAY0 - 864e5 + (h + 1) * 3600e3, change: +(v * w).toFixed(3) });
    }
    return out;
  }

  // Car charging by the hour: each day's kWh charged from 00:00 at 7.2 kW
  function evHourly(start) {
    const out = [];
    DAILY[HD.config.energy.totals.ev].forEach((v, i) => {
      let left = v; let h = 0;
      while (left > 0.05) {
        const ts = D0 + i * 864e5 + h * 3600e3; const c = Math.min(7.2, left);
        if (ts >= start) out.push({ start: ts, end: ts + 3600e3, change: +c.toFixed(2) });
        left -= c; h += 1;
      }
    });
    return out;
  }
  // Odometer: about 30 miles a day, ending at the snapshot reading
  function odometerDaily(start, id) {
    const s = HD.store.states[id]; const end = s ? parseFloat(s.state) : 7431;
    const out = []; const days = Math.max(1, Math.round((DAY0 - start) / 864e5));
    for (let i = 0; i <= days; i++) { const ts = DAY0 - (days - i) * 864e5; out.push({ start: ts, end: ts + 864e5, state: +(end - (days - i) * 30.5).toFixed(1) }); }
    return out;
  }
  // Charge level by the hour, to go with the demo's charging and mileage (made up: worse in the cold)
  function socHourly() {
    const id = HD.config.energy.totals.ev; const rows = new Map(evHourly(D0).map((r) => [r.start, r.change || 0])); const pack = HD.config.ev.batteryKwh;
    const days = Math.round((DAY0 - D0) / 864e5); const bought = [...rows.values()].reduce((a, v) => a + v, 0) * 0.9 || DAILY[id].reduce((a, v) => a + v, 0) * 0.9;
    const a = bought / days; let kwh = pack * 0.55; const out = [];
    for (let t = D0; t < DAY0; t += 3600e3) {
      const h = new Date(t).getHours(); kwh += (rows.get(t) || 0) * 0.9;
      if (h === 8 || h === 17) kwh -= (a / 2) * (1 - 0.018 * (demoTemp(t) - 11));
      out.push({ start: t, end: t + 3600e3, mean: Math.round(Math.max(3, Math.min(100, (kwh / pack) * 100))) });
    }
    return out;
  }
  const demoTemp = (ts) => 11 + 5 * Math.sin(ts / 864e5 / 4.2);
  // Solar string check: a steady roof, and a ground mount that has lost a third in the last week
  function pvCheck() {
    const mk = (n, kwp, ideal, share, fault) => ({ name: n, lastYear: [], days: Array.from({ length: 44 }, (_, i) => { const sun = ideal * kwp * (0.35 + 0.65 * Math.abs(Math.sin(i * 2.4))); return { day: DAY0 - (44 - i) * 864e5, ideal: sun, made: sun * share * (0.95 + 0.1 * Math.abs(Math.sin(i * 1.3))) * (fault && i > 37 ? 0.62 : 1) }; }) });
    return [mk('Roof', 4.7, 3.4, 0.82, false), mk('Ground mount', 1.62, 3.8, 0.7, true)];
  }
  // Hourly forecast for the solar hint: a sunny spell tomorrow
  function forecast() {
    const out = [];
    for (let i = 0; i < 48; i++) {
      const ts = SNAP + i * 3600e3; const h = new Date(ts).getHours();
      const rain = i > 12 && h >= 17 && h < 21;
      out.push({ datetime: new Date(ts).toISOString(), cloud_coverage: h >= 10 && h < 16 ? 18 : 70, condition: rain ? 'rainy' : h >= 10 && h < 16 ? 'partlycloudy' : 'cloudy',
        temperature: +(9 + 5 * Math.sin(((h - 8) / 24) * 2 * Math.PI)).toFixed(1), wind_speed: 9, precipitation: rain ? 1.2 : 0 });
    }
    return { response: { [HD.config.weather]: { forecast: out } } };
  }

  // Solar per string (made up, shaped like the real ones): roof since March, ground mount
  // since mid-May; a seasonal curve times a cloudiness that changes day to day
  function pvDay(n, dayStart) {
    const d = new Date(dayStart);
    if (d < new Date(n === 1 ? '2026-03-01' : '2026-05-14')) return 0;
    const doy = (dayStart - Date.parse('2026-01-01')) / 864e5;
    const season = 0.5 + 0.5 * Math.sin(((doy - 80) / 365) * 2 * Math.PI);
    const cloud = 0.35 + 0.65 * Math.abs(Math.sin(doy * 12.9898) * 43758.5453 % 1);
    return +(((n === 1 ? 22 : 7) * season * cloud) + (n === 1 ? 3 : 0.8)).toFixed(2);
  }
  function pvRows(n, start, period) {
    const out = [];
    let t = new Date(start); t.setHours(0, 0, 0, 0);
    for (; t.getTime() <= SNAP; t = new Date(t.getTime() + 864e5 + 3600e3), t.setHours(0, 0, 0, 0)) {
      const day = t.getTime(); const kwh = pvDay(n, day);
      if (period === 'day') { if (day + 864e5 <= DAY0 + 1) out.push({ start: day, end: day + 864e5, change: kwh }); continue; }
      for (let h = 7; h < 18; h++) {
        const ts = day + h * 3600e3; if (ts < start || ts + 3600e3 > SNAP) continue;
        out.push({ start: ts, end: ts + 3600e3, change: +(kwh * (Math.PI / 22) * Math.sin(((h - 7 + 0.5) / 11) * Math.PI)).toFixed(3) });
      }
    }
    return out;
  }


  // Hourly house use (car left out) and solar for the battery plan, spread from the daily totals
  const USE_SHAPE = [.6, .5, .5, .5, .5, .6, 1, 1.4, 1.3, 1.1, 1, 1, 1.1, 1, .9, .9, 1.1, 1.5, 1.8, 1.7, 1.5, 1.3, 1, .8];
  function hourlyTotals(id, start) {
    const t = HD.config.energy.totals; const out = [];
    const shapeSum = USE_SHAPE.reduce((a, v) => a + v, 0);
    DAILY[id].forEach((v, i) => {
      const day = D0 + i * 864e5; if (day + 864e5 <= start) return;
      for (let h = 0; h < 24; h++) {
        const ts = day + h * 3600e3; if (ts < start || ts >= DAY0) continue;
        const kwh = id === t.pv ? (h >= 7 && h < 18 ? v * (Math.PI / 22) * Math.sin(((h - 7 + 0.5) / 11) * Math.PI) : 0)
          : (v - DAILY[t.ev][i]) * USE_SHAPE[h] / shapeSum;
        out.push({ start: ts, end: ts + 3600e3, change: +kwh.toFixed(3) });
      }
    });
    return out;
  }
  // Plugs and appliances: made-up daily habits, by the hour, from when each was fitted
  const USES = {
    'sensor.sonoff_10026839a2_energy_month': { from: '2025-12-04', at: (h, d) => (h >= 8 && h < 23 ? (d % 7 < 5 ? 0.31 : 0.2) : 0.055) },
    'sensor.sonoff_s60zbtpg_summation_delivered': { from: '2026-02-11', at: (h, d) => (h >= 17 && h < 23 ? 0.14 + 0.05 * (d % 3) : 0.012) },
    'sensor.robot_vacuum_plug_summation_delivered': { from: '2026-02-11', at: (h, d) => (d % 2 === 0 && (h === 11 || h === 12) ? 0.16 : 0.005) },
    'sensor.tumble_dryer_plug_energy_month': { from: '2026-08-02', at: (h, d) => (d % 3 === 0 && (h === 13 || h === 14) ? 0.72 : 0) },
    'sensor.washing_machine_energy': { from: '2025-12-04', at: (h, d) => (d % 3 === 0 && h === 11 ? 0.85 : 0) },
  };
  function useRows(id, start, end) {
    const u = USES[id]; const out = [];
    for (let t = Math.max(start, Date.parse(`${u.from}T09:00:00`)); t < Math.min(end, SNAP) - 1800e3; t += 3600e3) {
      const d = new Date(t); const n = Math.floor(t / 864e5);
      out.push({ start: t, end: t + 3600e3, change: +(u.at(d.getHours(), n) * (0.8 + 0.4 * Math.abs(Math.sin(n * 7.3)))).toFixed(3) });
    }
    return out;
  }
  // Solar forecast: a clear-ish day today, duller tomorrow
  function solarForecast() {
    const m = new Map();
    [1.45, 0.8].forEach((peak, day) => { for (let h = 0; h < 24; h++) m.set(DAY0 + (day * 24 + h) * 3600e3, h >= 7 && h < 18 ? +(peak * Math.sin(((h - 6.5) / 11) * Math.PI)).toFixed(2) : 0); });
    return m;
  }

  // Regional carbon intensity: windy small hours, gas-heavy evening peak
  function carbon() {
    const rows = [];
    for (let i = 0; i < 96; i++) {
      const from = DAY0 + i * 1800e3; const h = (i / 2) % 24;
      const g = Math.max(45, Math.round(150 + 95 * Math.sin(((h - 11) / 24) * 2 * Math.PI) + 25 * Math.sin(i * 1.7) + (i > 48 ? -40 : 0)));
      const index = g < 80 ? 'very low' : g < 140 ? 'low' : g < 200 ? 'moderate' : g < 260 ? 'high' : 'very high';
      const gas = Math.max(5, Math.min(70, (g - 40) / 3.2));
      rows.push({ from, to: from + 1800e3, g, index, mix: [{ fuel: 'gas', perc: gas }, { fuel: 'wind', perc: 78 - gas }, { fuel: 'nuclear', perc: 12 }, { fuel: 'biomass', perc: 6 }, { fuel: 'imports', perc: 4 }] });
    }
    return { region: 'South England', rows };
  }

  // Doorbell ring pictures: simple drawn porches, made up
  function rings() {
    const at = [SNAP - 2.6 * 3600e3, SNAP - 7.9 * 3600e3, SNAP - 26 * 3600e3, SNAP - 49 * 3600e3];
    const tones = ['#5a6f86', '#7a6a58', '#4f6f63', '#6b5b7a'];
    return at.map((ts, i) => {
      const night = new Date(ts).getHours() >= 18 || new Date(ts).getHours() < 7;
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120"><rect width="160" height="120" fill="${night ? '#1d2430' : '#c9d3dc'}"/><rect x="0" y="86" width="160" height="34" fill="${night ? '#2b3340' : '#9aa4ad'}"/><rect x="58" y="22" width="44" height="66" rx="3" fill="${tones[i]}"/><circle cx="80" cy="44" r="9" fill="${night ? '#55606e' : '#e7c9a8'}"/><rect x="68" y="54" width="24" height="30" rx="6" fill="${night ? '#3a4452' : '#2f4f74'}"/>${i === 1 ? '<rect x="96" y="66" width="22" height="18" fill="#b8915a"/>' : ''}</svg>`;
      const d = new Date(ts); const p2 = (n) => String(n).padStart(2, '0');
      return { url: `data:image/svg+xml,${encodeURIComponent(svg)}`, at: ts, name: `ring_${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}_${p2(d.getHours())}${p2(d.getMinutes())}00.jpg` };
    });
  }

  // Week page: made-up events placed on the requested week's weekdays
  function demoEvents(sd) {
    const mon = new Date(sd.start_date_time); mon.setHours(0, 0, 0, 0);
    mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    const at = (day, h, m = 0) => { const d = new Date(mon); d.setDate(d.getDate() + day); d.setHours(h, m, 0, 0); return d.toISOString(); };
    const date = (day) => { const d = new Date(mon); d.setDate(d.getDate() + day); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const odd = Math.round(mon.getTime() / 6048e5) % 2 === 1;
    const fam = [
      { summary: 'Parents’ evening', start: at(1, 16, 30), end: at(1, 17), location: 'Primary school, 16:30' },
      { summary: 'Boiler service', start: at(3, 8, 30), end: at(3, 9, 15), location: 'Engineer ~08:30' },
      { summary: 'Lunch with Jo', start: at(3, 11), end: at(3, 12) },
      { summary: 'Non-uniform day', start: date(2), end: date(3) },
      { summary: 'Reminder: charity sale', start: at(4, 19), end: at(4, 19, 30) },
      ...(odd ? [{ summary: 'Refuse Collection', start: at(0, 9), end: at(0, 9, 20) }, { summary: 'Refuse Collection', start: at(7, 9), end: at(7, 9, 20) }] : []),
    ];
    const work = [
      { summary: 'Office day', start: date(0), end: date(1) },
      { summary: 'Parents’ evening', start: at(1, 16, 30), end: at(1, 17) },   // also on Family: shown once
    ];
    const res = {};
    [].concat(sd.entity_id).forEach((id) => { res[id] = { events: id === 'calendar.family' ? fam : id === 'calendar.work' ? work : [] }; });
    return res;
  }

  // A week of hourly humidity around each sensor's snapshot value; the kitchen steams up at meals
  function humHistory(id, start) {
    const base = Number(HD.store.states[id].state) || 55; const out = [];
    for (let s = Math.ceil(start / 3600e3) * 3600e3; s < SNAP - 3600e3; s += 3600e3) {
      const h = new Date(s).getHours();
      let v = base - 3 + 3 * Math.sin(((h - 4) / 24) * 2 * Math.PI) + ((s / 3600e3) % 7) * 0.3;
      if (/kitchen/.test(id) && (h === 8 || h === 18 || h === 19)) v += 12;
      out.push({ start: s, end: s + 3600e3, mean: Math.round(v * 10) / 10 });
    }
    return out;
  }

  // Garage over weeks: a cooling autumn with a cold snap, daily swing ~3°; hourly or daily rows with min/max
  function garageHistory(id, start, period) {
    const hum = /humidity$/.test(id); const step = period === 'day' ? 864e5 : 3600e3; const out = [];
    const at = (ts) => {
      const days = (SNAP - ts) / 864e5; const h = new Date(ts).getHours();
      const base = 10 + Math.min(days, 200) * 0.045 - (days > 3 && days < 6 ? 6 : 0);   // warmer further back, a frosty spell 3-6 days ago
      return base + 1.6 * Math.sin(((h - 9) / 24) * 2 * Math.PI) + Math.sin(ts / 2.3e8) * 0.8;
    };
    for (let s = Math.ceil(start / step) * step; s < SNAP - step; s += step) {
      const vs = []; for (let t = s; t < s + step; t += step / 12) vs.push(at(t));
      const h = (v) => Math.min(95, Math.max(35, 82 - v * 1.2));
      const f = hum ? vs.map(h) : vs;
      const r = (v) => Math.round(v * 10) / 10;
      out.push({ start: s, end: s + step, mean: r(f.reduce((a, b) => a + b, 0) / f.length), min: r(Math.min(...f)), max: r(Math.max(...f)) });
    }
    return out;
  }

  // The compressor's on/off history, traced from the demo heat pump power (on above 0.3 kW,
  // minute by minute), in Home Assistant's minimal_response shape (s, lu in seconds)
  function compressorHistory(start) {
    const fr = K['sensor.heat_pump_power_kw']; const rows = []; let last = null;
    for (let m = 0; m <= toMin('23:20'); m++) {
      const t = DAY0 + m * 60000; const st = interp(fr, m) > 0.3 ? 'on' : 'off';
      if (st === last) continue;
      last = st;
      if (t <= start) rows.length = 0;
      rows.push({ s: st, lu: Math.max(t, start) / 1000 });
    }
    return rows;
  }

  function callWS(msg) {
    if (msg.type === 'history/history_during_period' && (msg.entity_ids || []).includes('binary_sensor.heat_pump_compressor')) {
      return Promise.resolve({ 'binary_sensor.heat_pump_compressor': compressorHistory(Date.parse(msg.start_time)) });
    }
    if (msg.type === 'call_service' && msg.domain === 'calendar' && msg.service === 'get_events') return Promise.resolve({ response: demoEvents(msg.service_data) });
    if (msg.type !== 'recorder/statistics_during_period') return Promise.resolve(null);
    const res = {};
    const start = Date.parse(msg.start_time);
    msg.statistic_ids.forEach((id) => {
      const pvn = (id.match(/pv([12])_accumulated_energy$/) || [])[1];
      if (msg.period === 'hour' && (HD.config.ev.car.sources || []).some((x) => x.soc === id)) res[id] = socHourly();
      else if (msg.period === 'month' && USES[id]) res[id] = [{ start: Date.parse(`${USES[id].from}T00:00:00`), change: 0 }];
      else if (msg.period === 'hour' && USES[id]) res[id] = useRows(id, start, Date.parse(msg.end_time));
      else if (pvn) res[id] = pvRows(Number(pvn), start, msg.period);
      else if (/^sensor\.garage_(temperature|humidity)$/.test(id) && (msg.period === 'day' || (msg.period === 'hour' && start < DAY0 - 864e5))) res[id] = garageHistory(id, start, msg.period);
      else if (msg.period === '5minute') res[id] = fiveMinute(id);
      else if (msg.period === 'hour' && /humidity$/.test(id) && HD.store.states[id]) res[id] = humHistory(id, start);
      else if (msg.period === 'hour' && TEMPS[id]) res[id] = TEMPS[id].map((v, i) => ({ start: T0 + i * 3600e3, end: T0 + (i + 1) * 3600e3, mean: v }));
      else if (msg.period === 'hour' && id === HD.config.energy.totals.import) res[id] = start >= DAY0 - 3600e3 ? hourlyGrid(1) : start === DAY0 - 864e5 ? yesterdayGrid(id) : null;
      else if (msg.period === 'hour' && id === HD.config.energy.totals.export) res[id] = start >= DAY0 - 3600e3 ? hourlyGrid(-1) : start === DAY0 - 864e5 ? yesterdayGrid(id) : null;
      else if (msg.period === 'hour' && id === HD.config.energy.totals.ev && DAILY[id]) res[id] = evHourly(start);
      else if (msg.period === 'hour' && (id === HD.config.energy.totals.load || id === HD.config.energy.totals.pv) && DAILY[id]) res[id] = hourlyTotals(id, start);
      else if (msg.period === 'day' && /odometer/.test(id)) res[id] = odometerDaily(start, id);
      else if (msg.period === 'day' && DAILY[id]) res[id] = DAILY[id].map((v, i) => ({ start: D0 + i * 864e5, end: D0 + (i + 1) * 864e5, change: v }));
      if (res[id] === null || res[id] === undefined) delete res[id];
    });
    return Promise.resolve(res);
  }

  HD.demo = {
    snapshotTime: SNAP,
    carSchedule: { mode: 'StartAt', startMin: 15, pending: true, departMin: 780, precond: true, precondTimes: 'weekdays', offPeak: false },
    dryerHistory: [   // two earlier dries this week; this one is still running
      { start: SNAP - 3 * 864e5 - 5 * 3600e3, end: SNAP - 3 * 864e5 - 5 * 3600e3 + 131 * 60e3 },
      { start: SNAP - 864e5 - 2 * 3600e3, end: SNAP - 864e5 - 2 * 3600e3 + 104 * 60e3 },
      { start: SNAP - 81 * 60e3, end: null },
    ],
    washerLast: { start: SNAP - 864e5 - 3 * 3600e3, end: SNAP - 864e5 - 3 * 3600e3 + 68 * 60e3 },   // yesterday's wash; this one is still running
    trackerIncomeYesterday: { gbp: 3.10, entries: 1, pending: 0, estimated: false },
    trackerIncome: { gbp: 1.85, entries: 1, pending: 0, estimated: true, netAfter: null },
    trackerDrift: [{ name: 'Always-on load', direction: 'up', change: 62, unit: 'W', digits: 0 }],
    pvCheck,
    trackerWeather: { temps: Array.from({ length: 40 }, (_, i) => { const t = DAY0 - (40 - i) * 864e5; const d = new Date(t); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, +demoTemp(t).toFixed(1)]; }), perDegree: 1.05, week: 13.2, weekKwh: 6.1, warmDay: 2.4 },
    trackerCop: { today: 4.42, todayKwh: 7.1, todayHeat: 31, heating: 4.47, hotWater: 4.76, yesterday: 2.9, month: 3.63, year: 3.41, design: 3.78, eta: 0.495, measured: true, metered: true, meteredFrom: '2026-12-08' },
    start() {
      HD.store.states = buildStates();
      if (HD.ac) HD.ac.setExtras({ 'climate.living_room': ['select.living_room_vane_position', 'switch.living_room_beeper', 'switch.living_room_display'] });
      HD.store.setStatus('demo', 'Demo · snapshot from 18 Oct 2026, 23:20');
    },
    callWS,
    forecast,
    carbon,
    solarForecast,
    health: {
      sys: { cpu_percent: 9, memory_used_percent: 58, memory_used_mb: 2270, memory_free_mb: 1650 },
      box: { disk: { total: 28, used: 14.2, free: 12.6 }, boot: SNAP - 17 * 864e5, issues: 0, unhealthy: [] },
    },
    rings,
    callService(domain, service, data) {
      // Make toggles feel real in the demo
      const id = data && data.entity_id;
      const s = id && HD.store.states[id];
      if (s) {
        if (service === 'turn_on') s.state = 'on';
        else if (service === 'turn_off') s.state = 'off';
        else if (service === 'select_option') s.state = data.option;
        else if ((domain === 'input_number' || domain === 'number') && service === 'set_value') s.state = String(data.value);
        else if (domain === 'input_datetime' && service === 'set_datetime') s.state = data.time;
        else if (domain === 'climate') {
          const k = { set_temperature: 'temperature', set_fan_mode: 'fan_mode', set_swing_mode: 'swing_mode', set_swing_horizontal_mode: 'swing_horizontal_mode', set_preset_mode: 'preset_mode', set_humidity: 'humidity' }[service];
          if (k) s.attributes[k] = data[k];
          if (service === 'set_hvac_mode') { s.state = data.hvac_mode; s.attributes.hvac_action = { cool: 'cooling', heat: 'heating', dry: 'drying', fan_only: 'fan' }[data.hvac_mode] || 'idle'; if (data.hvac_mode === 'off') s.attributes.hvac_action = 'off'; }
        }
        else if (domain === 'dreame_vacuum' || domain === 'vacuum') {
          const segs = [].concat(data.segments || []);
          if (service === 'vacuum_clean_segment') Object.assign(s.attributes, { active_segments: segs, current_segment: segs[0] });
          if (service === 'start') s.attributes.active_segments = (s.attributes.rooms[s.attributes.selected_map] || []).map((r) => r.id);
          s.state = { vacuum_clean_segment: 'cleaning', start: 'cleaning', pause: 'paused', return_to_base: 'returning' }[service] || s.state;
          if (s.state !== 'cleaning') s.attributes.active_segments = [];
        }
        // Vacuum part reset: its count goes back to 100%
        const reset = domain === 'button' && service === 'press' && id.match(/^button\.dreame_vacuum_reset_(\w+)$/);
        if (reset) {
          const k = { sensor: 'sensor_dirty', wheel: 'wheel_dirty' }[reset[1]] || reset[1];
          const l = HD.store.states[`sensor.dreame_vacuum_${k}_left`]; if (l) { l.state = '100'; HD.store.emit(l.entity_id); }
        }
        // PC power button: shutdown → HASS.Agent goes offline; wake → back online, a few seconds later
        if (domain === 'button' && service === 'press' && /^button\.(pandapc_shutdown_pc|wake_on_lan_pc)$/.test(id)) {
          const agent = HD.store.states['button.pandapc_shutdown_pc'];
          const off = id === 'button.pandapc_shutdown_pc';
          if (agent) setTimeout(() => { agent.state = off ? 'unavailable' : 'unknown'; HD.store.emit('button.pandapc_shutdown_pc'); }, 3000);
        }
        HD.store.emit(id);
      }
      return Promise.resolve();
    },
  };
})();
