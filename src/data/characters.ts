export const CHARACTER_IDS = [
  'rizal',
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
] as const;

export type CharacterId = (typeof CHARACTER_IDS)[number];

export const SPEAKER_TO_CHARACTER_ID: Record<string, CharacterId> = {
  rizal: 'rizal',
  'datuak rajo mudo': 'datuak_rajo_mudo',
  datuak: 'datuak_rajo_mudo',
  'anduang ros': 'anduang_ros',
  anduang: 'anduang_ros',
  'mak sati': 'mak_sati',
  farel: 'farel',
  rehan: 'rehan',
  bagas: 'bagas',
  diki: 'diki',
  intan: 'intan',
  nisa: 'nisa',
  aulia: 'aulia',
  nadya: 'nadya',
  'tek yanti': 'tek_yanti',
  'uni fitri': 'uni_fitri',
  'mak darman': 'mak_darman',
  'uni rahmi': 'uni_rahmi',
  'uda hendra': 'uda_hendra',
  hendra: 'uda_hendra',
  'niniak nur': 'niniak_nur',
  'mak nur': 'niniak_nur',
};

export function resolveCharacterIdFromSpeaker(speaker: string): CharacterId | null {
  const key = speaker.trim().toLowerCase();
  return SPEAKER_TO_CHARACTER_ID[key] ?? null;
}
