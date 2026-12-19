import type { NpcId } from './npcProfiles';
import type { TimeOfDay } from '../state/GameState';

export type NpcLocationId = 'outdoor' | 'rumah_gadang' | 'surau' | 'lapau';

export const ALL_NPC_IDS: readonly NpcId[] = [
  'datuak_rajo_mudo',
  'anduang_ros',
  'mak_sati',
  'farel',
  'rehan',
  'bagas',
  'diki',
  'intan',
  'nisa',
  'aulia',
  'nadya',
  'tek_yanti',
  'uni_fitri',
  'mak_darman',
  'uni_rahmi',
  'uda_hendra',
  'niniak_nur',
];

/**
 * Single source of truth for where each of the 17 NPCs is during each TimeOfDay.
 * Guarantees no NPC ever appears simultaneously in two scenes (outdoor + interior).
 * Tek Yanti is stationed outside Lapau so buying food is accessible outdoors.
 */
export const NPC_LOCATION_SCHEDULE: Readonly<Record<NpcId, Readonly<Record<TimeOfDay, NpcLocationId>>>> = {
  datuak_rajo_mudo: { PAGI: 'rumah_gadang', SIANG: 'rumah_gadang', SORE: 'outdoor', MALAM: 'rumah_gadang' },
  anduang_ros: { PAGI: 'rumah_gadang', SIANG: 'rumah_gadang', SORE: 'outdoor', MALAM: 'rumah_gadang' },
  aulia: { PAGI: 'rumah_gadang', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'rumah_gadang' },
  mak_sati: { PAGI: 'outdoor', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'outdoor' },
  farel: { PAGI: 'surau', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'surau' },
  bagas: { PAGI: 'surau', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'surau' },
  rehan: { PAGI: 'outdoor', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'outdoor' },
  diki: { PAGI: 'outdoor', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'outdoor' },
  tek_yanti: { PAGI: 'outdoor', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'outdoor' },
  nisa: { PAGI: 'lapau', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'lapau' },
  uni_fitri: { PAGI: 'lapau', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'lapau' },
  uni_rahmi: { PAGI: 'outdoor', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'outdoor' },
  uda_hendra: { PAGI: 'outdoor', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'outdoor' },
  mak_darman: { PAGI: 'outdoor', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'outdoor' },
  niniak_nur: { PAGI: 'outdoor', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'outdoor' },
  intan: { PAGI: 'outdoor', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'outdoor' },
  nadya: { PAGI: 'outdoor', SIANG: 'outdoor', SORE: 'outdoor', MALAM: 'outdoor' },
};

export function getNpcLocation(npcId: NpcId, timeOfDay: TimeOfDay): NpcLocationId {
  return NPC_LOCATION_SCHEDULE[npcId]?.[timeOfDay] ?? 'outdoor';
}

export function getNpcsAtLocation(location: NpcLocationId, timeOfDay: TimeOfDay): NpcId[] {
  return ALL_NPC_IDS.filter((id) => getNpcLocation(id, timeOfDay) === location);
}
