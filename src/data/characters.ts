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
