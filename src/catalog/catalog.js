// What equipment exists. One line per item; each is drawn by one of ten archetypes (see scene/archetypes), so adding
// an item is adding a line. Sizes are metres (w across, d deep, h tall); tempC is the set temperature if it has one;
// holds = it stores things (shows the rack > drawer > box tree); detail picks an instrument's signature motion.
// Unknown slugs in the sheet render as a labelled grey box, never an error.

export const ARCHETYPE_NAMES = [
  'upright_door', 'chest_lid', 'bench_door', 'bench_lid', 'hood', 'instrument', 'surface', 'storage_cabinet', 'fixture', 'custom',
];

const COLD = 'Cold & cryo storage';
const HEAT = 'Heating & incubation';
const SPIN = 'Centrifuges & mixing';
const SAFE = 'Safety & airflow';
const MOLBIO = 'Molecular biology & analysis';
const MICRO = 'Microscopy & cytometry';
const BIG = 'High-end instruments';
const MEASURE = 'Measurement';
const UTIL = 'Utilities';
const FURN = 'Furniture & fixtures';

const item = (name, category, archetype, [w, d, h], color, extra = {}) =>
  ({ name, category, archetype, w, d, h, color, tempC: null, holds: false, ...extra });
const cold = (name, archetype, size, tempC, color = '#f1f4f7') => item(name, COLD, archetype, size, color, { tempC, holds: true });

export const CATALOG = {
  // Cold & cryo storage
  freezer_upright_m80: cold('−80 °C upright freezer', 'upright_door', [0.8, 0.8, 1.9], -80),
  freezer_chest_m80: cold('−80 °C chest freezer', 'chest_lid', [1.5, 0.8, 0.95], -80),
  freezer_m20: cold('−20 °C freezer', 'upright_door', [0.7, 0.7, 1.85], -20),
  fridge_4: cold('4 °C fridge', 'upright_door', [0.7, 0.7, 1.8], 4, '#eef3f6'),
  flammable_safe_fridge: cold('Flammable-safe fridge', 'upright_door', [0.7, 0.7, 1.8], 4, '#f6e6e0'),
  blood_bank_fridge: cold('Blood-bank fridge', 'upright_door', [0.8, 0.8, 1.9], 4, '#f6e0e4'),
  cold_room_walk_in: cold('Walk-in cold room', 'upright_door', [3, 2.5, 2.4], 4, '#e3edf5'),
  ln2_dewar: cold('LN2 dewar / cryo tank', 'chest_lid', [0.7, 0.7, 1], -196, '#dfe7ee'),
  dry_ice_box: cold('Dry-ice box', 'chest_lid', [0.8, 0.5, 0.5], -78, '#e8ecef'),
  ice_machine: item('Ice machine', COLD, 'chest_lid', [0.8, 0.7, 1], '#e3edf5'),

  // Heating & incubation
  co2_incubator: item('CO₂ incubator', HEAT, 'upright_door', [0.7, 0.75, 0.95], '#e9efe9', { tempC: 37 }),
  bacterial_incubator: item('Bacterial incubator', HEAT, 'upright_door', [0.7, 0.7, 1.1], '#ece9e1', { tempC: 37 }),
  shaking_incubator: item('Shaking incubator', HEAT, 'upright_door', [0.8, 0.7, 0.9], '#e1e9ec', { tempC: 37 }),
  hybridisation_oven: item('Hybridisation oven', HEAT, 'bench_door', [0.6, 0.5, 0.45], '#e6e2ec', { tempC: 42 }),
  hot_air_oven: item('Hot-air oven', HEAT, 'upright_door', [0.7, 0.6, 1], '#efe6dc', { tempC: 120 }),
  vacuum_oven: item('Vacuum oven', HEAT, 'bench_door', [0.5, 0.5, 0.45], '#e9e1dc', { tempC: 80 }),
  muffle_furnace: item('Muffle furnace', HEAT, 'bench_door', [0.45, 0.5, 0.4], '#dcd8d4', { tempC: 900 }),
  water_bath: item('Water bath', HEAT, 'chest_lid', [0.4, 0.3, 0.2], '#dfe9ee', { tempC: 37 }),
  dry_block: item('Dry / heat block', HEAT, 'bench_lid', [0.2, 0.2, 0.12], '#dcdfe3'),
  hot_plate_stirrer: item('Hot plate / stirrer', HEAT, 'bench_lid', [0.2, 0.3, 0.12], '#d9dde1'),
  autoclave: item('Autoclave', HEAT, 'bench_door', [0.7, 0.7, 0.9], '#e2e6ea', { tempC: 121 }),
  microwave: item('Microwave', HEAT, 'bench_door', [0.5, 0.4, 0.3], '#cfd6dc'),

  // Centrifuges & mixing
  microcentrifuge: item('Microcentrifuge', SPIN, 'bench_lid', [0.28, 0.35, 0.22], '#e4e8ec'),
  centrifuge_benchtop: item('Benchtop centrifuge', SPIN, 'bench_lid', [0.6, 0.55, 0.35], '#e4e8ec'),
  centrifuge_floor: item('Floor centrifuge', SPIN, 'bench_lid', [0.8, 0.75, 0.9], '#e1e5ea'),
  ultracentrifuge: item('Ultracentrifuge', SPIN, 'bench_lid', [0.8, 0.8, 0.85], '#dde2e8'),
  vortex_mixer: item('Vortex mixer', SPIN, 'bench_lid', [0.15, 0.2, 0.15], '#d8dde2'),
  shaker_rocker: item('Shaker / rocker', SPIN, 'bench_lid', [0.45, 0.35, 0.12], '#dfe3e7'),
  orbital_shaker: item('Orbital shaker', SPIN, 'bench_lid', [0.5, 0.5, 0.2], '#dfe3e7'),
  sonicator: item('Sonicator', SPIN, 'bench_lid', [0.3, 0.3, 0.3], '#e1e4e8'),
  homogeniser: item('Homogeniser', SPIN, 'bench_lid', [0.25, 0.25, 0.35], '#e1e4e8'),
  magnetic_stirrer: item('Magnetic stirrer', SPIN, 'bench_lid', [0.2, 0.2, 0.1], '#d9dde1'),

  // Safety & airflow
  biosafety_cabinet: item('Biosafety cabinet (Class II)', SAFE, 'hood', [1.2, 0.8, 2.2], '#e0e6ee'),
  laminar_flow_hood: item('Laminar flow hood', SAFE, 'hood', [1.2, 0.7, 1.9], '#e0e6ee'),
  fume_hood: item('Chemical fume hood', SAFE, 'hood', [1.5, 0.8, 2.3], '#e6e3da'),
  pcr_hood: item('PCR hood', SAFE, 'hood', [0.8, 0.6, 0.65], '#e0e6ee'),
  glove_box: item('Glove box / anaerobic chamber', SAFE, 'hood', [1.2, 0.8, 1], '#dfe5e0'),
  chemical_storage_cabinet: item('Chemical storage cabinet', SAFE, 'storage_cabinet', [0.9, 0.5, 1.9], '#e9e6d6', { holds: true }),
  flammables_cabinet: item('Flammables cabinet', SAFE, 'storage_cabinet', [0.9, 0.5, 1.9], '#f2dfa8', { holds: true }),
  acid_base_cabinet: item('Acid / base cabinet', SAFE, 'storage_cabinet', [0.6, 0.5, 1.9], '#e8e1ea', { holds: true }),
  gas_cylinder_rack: item('Gas cylinder rack', SAFE, 'fixture', [0.8, 0.3, 1.5], '#d8dde0'),
  eyewash_station: item('Eyewash / safety shower', SAFE, 'fixture', [0.4, 0.3, 1.1], '#cfe8d4'),

  // Molecular biology & analysis
  thermocycler: item('Thermocycler (PCR)', MOLBIO, 'bench_lid', [0.3, 0.4, 0.25], '#e4e8ec'),
  qpcr_machine: item('qPCR machine', MOLBIO, 'bench_lid', [0.4, 0.5, 0.45], '#e4e8ec'),
  gel_electrophoresis_rig: item('Gel electrophoresis rig', MOLBIO, 'bench_lid', [0.35, 0.3, 0.15], '#dfe3e7'),
  gel_imager: item('Gel imager', MOLBIO, 'instrument', [0.5, 0.45, 0.55], '#e1e5ea', { detail: 'flash' }),
  western_blot_imager: item('Western blot imager / transfer', MOLBIO, 'instrument', [0.55, 0.5, 0.6], '#e1e5ea', { detail: 'flash' }),
  plate_reader: item('Plate reader', MOLBIO, 'instrument', [0.5, 0.5, 0.35], '#e4e8ec', { detail: 'tray' }),
  spectrophotometer: item('Spectrophotometer / NanoDrop', MOLBIO, 'instrument', [0.4, 0.35, 0.2], '#e4e8ec'),
  fluorometer: item('Fluorometer', MOLBIO, 'instrument', [0.25, 0.2, 0.15], '#e4e8ec'),
  cell_counter: item('Cell counter', MOLBIO, 'instrument', [0.3, 0.3, 0.3], '#e4e8ec'),
  plate_washer: item('Plate washer', MOLBIO, 'instrument', [0.45, 0.45, 0.3], '#e1e5ea'),
  liquid_handler: item('Liquid-handling robot', MOLBIO, 'instrument', [1.2, 0.8, 0.85], '#e1e6ee', { detail: 'arm' }),
  speedvac: item('SpeedVac', MOLBIO, 'bench_lid', [0.5, 0.5, 0.35], '#e1e5ea'),
  lyophiliser: item('Lyophiliser / freeze dryer', MOLBIO, 'bench_lid', [0.5, 0.5, 0.45], '#e1e5ea'),
  bioreactor: item('Bioreactor / fermenter', MOLBIO, 'instrument', [0.5, 0.5, 0.8], '#dfe8e3'),

  // Microscopy & cytometry
  microscope_light: item('Light microscope', MICRO, 'instrument', [0.3, 0.4, 0.45], '#e6e6ea', { detail: 'stage' }),
  microscope_fluorescence: item('Fluorescence microscope', MICRO, 'instrument', [0.5, 0.55, 0.6], '#e1e1ea', { detail: 'stage' }),
  microscope_confocal: item('Confocal microscope', MICRO, 'instrument', [0.9, 0.8, 0.8], '#dcdce6', { detail: 'stage' }),
  flow_cytometer: item('Flow cytometer', MICRO, 'instrument', [0.6, 0.7, 0.65], '#e1e6ea', { detail: 'laser' }),
  cell_sorter: item('Cell sorter (FACS)', MICRO, 'instrument', [0.9, 0.9, 0.9], '#dde3ea', { detail: 'laser' }),

  // High-end instruments
  sequencer: item('DNA sequencer', BIG, 'instrument', [0.6, 0.6, 0.55], '#e1e6ee', { detail: 'scan' }),
  mass_spectrometer: item('Mass spectrometer', BIG, 'instrument', [1, 0.8, 1.1], '#dfe3ea', { detail: 'spectrum' }),
  hplc: item('HPLC', BIG, 'instrument', [0.6, 0.6, 0.55], '#e1e6ea', { detail: 'trace' }),
  fplc: item('FPLC', BIG, 'instrument', [0.6, 0.6, 0.55], '#e1e6ea', { detail: 'trace' }),
  nmr: item('NMR', BIG, 'instrument', [1, 1, 2], '#dcdfe6', { detail: 'spectrum' }),
  xray_em: item('X-ray / EM equipment', BIG, 'instrument', [1, 1, 1.8], '#dcdfe6'),
  icp_gcms: item('ICP / GC-MS', BIG, 'instrument', [0.9, 0.7, 0.8], '#dfe3ea', { detail: 'spectrum' }),

  // Measurement
  balance_analytical: item('Analytical balance', MEASURE, 'instrument', [0.25, 0.35, 0.3], '#e6e8ea', { detail: 'door' }),
  balance_top_loading: item('Top-loading balance', MEASURE, 'instrument', [0.25, 0.3, 0.12], '#e6e8ea'),
  ph_meter: item('pH meter', MEASURE, 'instrument', [0.2, 0.2, 0.2], '#e6e8ea'),
  conductivity_meter: item('Conductivity meter', MEASURE, 'instrument', [0.2, 0.2, 0.2], '#e6e8ea'),
  pipette_calibration_station: item('Pipette calibration station', MEASURE, 'instrument', [0.4, 0.35, 0.35], '#e4e8ec'),

  // Utilities
  water_purification: item('Water purification system', UTIL, 'instrument', [0.6, 0.5, 0.8], '#dde8ee'),
  glassware_washer: item('Glassware washer', UTIL, 'bench_door', [0.65, 0.65, 0.85], '#e2e6ea'),
  vacuum_pump: item('Vacuum pump', UTIL, 'bench_lid', [0.3, 0.25, 0.3], '#dfe3e7'),
  gas_panel: item('Compressed-air / gas panel', UTIL, 'fixture', [0.6, 0.2, 0.8], '#d8dde0'),
  ups_power: item('UPS / power unit', UTIL, 'instrument', [0.3, 0.4, 0.5], '#d9dde1'),

  // Furniture & fixtures
  bench: item('Bench', FURN, 'surface', [1.2, 0.6, 0.9], '#9aa5af'),
  island_bench: item('Island bench', FURN, 'surface', [2, 1, 0.9], '#9aa5af'),
  desk: item('Desk / computer station', FURN, 'surface', [1.4, 0.7, 0.75], '#b3a58f'),
  sink: item('Sink', FURN, 'fixture', [0.9, 0.6, 0.9], '#dfe5e9'),
  shelving_unit: item('Shelving unit', FURN, 'storage_cabinet', [1, 0.4, 1.8], '#cfc6b6', { holds: true }),
  wall_shelf: item('Wall shelf', FURN, 'storage_cabinet', [1, 0.3, 0.4], '#cfc6b6', { holds: true }),
  drawer_cabinet: item('Drawer cabinet', FURN, 'storage_cabinet', [0.6, 0.5, 0.8], '#d4cdbf', { holds: true }),
  whiteboard: item('Whiteboard', FURN, 'fixture', [1.2, 0.1, 1.6], '#f4f6f8'),
  trolley: item('Trolley / cart', FURN, 'fixture', [0.6, 0.4, 0.9], '#cfd5da'),
  waste_bin_biohazard: item('Biohazard / waste bin', FURN, 'fixture', [0.4, 0.4, 0.6], '#e8b4b4'),
  sharps_bin: item('Sharps bin', FURN, 'fixture', [0.2, 0.2, 0.3], '#e8d98a'),

  custom: item('Custom', 'Custom', 'custom', [0.8, 0.8, 1], '#b9c3cc'),
};

// Storage and furniture never "run": a fridge in the lab is simply on. Run status is for instruments and devices.
const NEVER_RUNS = new Set(['surface', 'fixture', 'storage_cabinet']);

const positive = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback);

/** Catalog entry for a sheet row, with the row's own size/colour/archetype overrides applied. */
export function resolveKind(row) {
  const slug = row.kind ?? '';
  const base = CATALOG[slug] ?? { ...CATALOG.custom, name: row.name || slug || 'Equipment' };
  const archetype = slug === 'custom' && ARCHETYPE_NAMES.includes(row.archetype) ? row.archetype : base.archetype;
  return {
    ...base,
    slug,
    archetype,
    w: positive(row.w, base.w),
    d: positive(row.d, base.d),
    h: positive(row.h, base.h),
    color: row.color || base.color,
    runs: base.runs ?? !(base.holds || NEVER_RUNS.has(archetype)),
  };
}
