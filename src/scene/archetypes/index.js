// archetype name -> (spec, tweens) => ArchetypeModel
//   spec  = { w, d, h, color, name, kind, tempC, holds, slots, detail? }
//   model = { group, setOpen(open): Promise, tick(nowMs, state, progress, reduced),
//             and for storage: slotGroup(i), slotInfo, focus(slot|null): Promise }
import uprightDoor from './upright_door.js';
import chestLid from './chest_lid.js';
import benchDoor from './bench_door.js';
import benchLid from './bench_lid.js';
import hood from './hood.js';
import instrument from './instrument.js';
import surface from './surface.js';
import storageCabinet from './storage_cabinet.js';
import fixture from './fixture.js';
import custom from './custom.js';

export const ARCHETYPES = {
  upright_door: uprightDoor,
  chest_lid: chestLid,
  bench_door: benchDoor,
  bench_lid: benchLid,
  hood,
  instrument,
  surface,
  storage_cabinet: storageCabinet,
  fixture,
  custom,
};
