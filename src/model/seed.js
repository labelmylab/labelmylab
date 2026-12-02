// What a freshly initialised sheet starts with: one building, one floor, one room.
import { newId, nowIso } from './schema.js';

export function seedData(now = nowIso()) {
  const stamp = { updated_at: now, updated_by: '', deleted: false };
  const building = { id: newId(), name: 'Main', position: 1, ...stamp };
  const floor = { id: newId(), building_id: building.id, name: 'Ground', level: 0, ...stamp };
  const room = { id: newId(), floor_id: floor.id, name: 'Lab', x: 0, z: 0, w: 6, d: 4, position: 1, ...stamp };
  return {
    buildings: [building],
    floors: [floor],
    rooms: [room],
    meta: [{ key: 'schema_version', value: '1', updated_at: now, updated_by: '' }],
  };
}
