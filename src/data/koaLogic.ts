export type KoaCardId =
  | 'koa_0'
  | 'koa_1'
  | 'koa_2'
  | 'koa_3'
  | 'koa_4'
  | 'koa_5'
  | 'koa_6'
  | 'koa_7'
  | 'koa_8';

export type KoaSuit = 'merah' | 'geometris' | 'lingkar';

export interface KoaCardMeta {
  id: KoaCardId;
  label: string;
  shortTag: string;
  suit: KoaSuit;
  accentColor: number;
  accentHex: string;
}

export const KOA_CARD_TYPES: readonly KoaCardMeta[] = [
  { id: 'koa_0', label: 'Kapalo Merah', shortTag: 'M1', suit: 'merah', accentColor: 0xd93838, accentHex: '#f87171' },
  { id: 'koa_1', label: 'Lidi Merah', shortTag: 'M2', suit: 'merah', accentColor: 0xd93838, accentHex: '#f87171' },
  { id: 'koa_2', label: 'Bulek Merah', shortTag: 'M3', suit: 'merah', accentColor: 0xd93838, accentHex: '#f87171' },
  { id: 'koa_3', label: 'Gigi Sikek', shortTag: 'G1', suit: 'geometris', accentColor: 0xd4a024, accentHex: '#ffd875' },
  { id: 'koa_4', label: 'Wajik Kaco', shortTag: 'G2', suit: 'geometris', accentColor: 0xd4a024, accentHex: '#ffd875' },
  { id: 'koa_5', label: 'Tigo Bulek', shortTag: 'G3', suit: 'geometris', accentColor: 0xd4a024, accentHex: '#ffd875' },
  { id: 'koa_6', label: 'Sinar Pagi', shortTag: 'L1', suit: 'lingkar', accentColor: 0x38bdf8, accentHex: '#7dd3fc' },
  { id: 'koa_7', label: 'Titiak Tigo', shortTag: 'L2', suit: 'lingkar', accentColor: 0x38bdf8, accentHex: '#7dd3fc' },
  { id: 'koa_8', label: 'Ombak Laut', shortTag: 'L3', suit: 'lingkar', accentColor: 0x38bdf8, accentHex: '#7dd3fc' },
];

export const KOA_META_BY_ID: Readonly<Record<KoaCardId, KoaCardMeta>> = Object.fromEntries(
  KOA_CARD_TYPES.map((c) => [c.id, c])
) as Record<KoaCardId, KoaCardMeta>;

export interface KoaCard {
  uid: number;
  id: KoaCardId;
}

export function createShuffledKoaDeck(rng: () => number = Math.random): KoaCard[] {
  const deck: KoaCard[] = [];
  let uid = 1;
  // 9 types x 4 copies = 36 cards (fast < 1 min matches!)
  for (const meta of KOA_CARD_TYPES) {
    for (let copy = 0; copy < 4; copy++) {
      deck.push({ uid: uid++, id: meta.id });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function countById(hand: readonly KoaCard[]): Map<KoaCardId, number> {
  const map = new Map<KoaCardId, number>();
  for (const c of hand) {
    map.set(c.id, (map.get(c.id) ?? 0) + 1);
  }
  return map;
}

/**
 * Checks if a 5-card hand wins Koa: 1 Trio (3 identical) + 1 Pair (2 identical).
 */
export function isWinningHand5(hand: readonly KoaCard[]): boolean {
  if (hand.length !== 5) return false;
  const counts = Array.from(countById(hand).values()).sort((a, b) => a - b);
  return counts.length === 2 && counts[0] === 2 && counts[1] === 3;
}

/**
 * Checks if a 6-card hand (after drawing) contains any 5-card winning combination.
 * Returns the index of the spare card to discard, or -1 if no win yet.
 */
export function findWinningDiscardIndex(hand6: readonly KoaCard[]): number {
  if (hand6.length !== 6) return -1;
  for (let i = 0; i < hand6.length; i++) {
    const five = hand6.filter((_, idx) => idx !== i);
    if (isWinningHand5(five)) return i;
  }
  return -1;
}

/**
 * Picks the best index to discard from a hand (prefers singletons; protects pairs/trios).
 */
export function chooseRecommendedDiscardIndex(hand: readonly KoaCard[]): number {
  const winIdx = findWinningDiscardIndex(hand);
  if (winIdx !== -1) return winIdx;

  const counts = countById(hand);
  // First look for a singleton (count === 1)
  let bestIdx = 0;
  let bestCount = 99;
  for (let i = 0; i < hand.length; i++) {
    const cnt = counts.get(hand[i].id) ?? 1;
    if (cnt < bestCount) {
      bestCount = cnt;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Decides whether a player/NPC should pick up the top discard card.
 * Picks it up if it forms a pair, trio, or completes a win!
 */
export function shouldTakeDiscard(hand5: readonly KoaCard[], discardCard: KoaCard): boolean {
  if (findWinningDiscardIndex([...hand5, discardCard]) !== -1) return true;
  const counts = countById(hand5);
  const existing = counts.get(discardCard.id) ?? 0;
  return existing >= 1 && existing < 3;
}

export function sortKoaHand(hand: KoaCard[]): KoaCard[] {
  return [...hand].sort((a, b) => a.id.localeCompare(b.id) || a.uid - b.uid);
}

export function describeHandProgress(hand: readonly KoaCard[]): string {
  const counts = Array.from(countById(hand).values());
  const trios = counts.filter((n) => n >= 3).length;
  const pairs = counts.filter((n) => n === 2).length;
  if (trios >= 1 && pairs >= 1) return 'SIAP KOA!';
  if (trios >= 1) return '1 Trio • Cari 1 Pasang';
  if (pairs >= 2) return '2 Pasang • Cari 1 kembaran!';
  if (pairs === 1) return '1 Pasang • Cari Trio & Pasang';
  return 'Kumpulkan 1 Trio + 1 Pasang';
}
