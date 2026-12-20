import type { MainQuestDef } from '../data/mainQuests';
import { getNpcProfile, type NpcId } from '../data/npcProfiles';
import type { SideQuestDef } from '../data/sideQuests';
import { gameState, type ActivityId } from './GameState';
import { hasKnownIdentity, isFamilyNpc, socialState } from './SocialState';

interface ActivitySocialReward {
  npcId: NpcId;
  winDelta: number;
  finishDelta: number;
  memoryLabel: string;
}

const ACTIVITY_SOCIAL_REWARDS: Partial<Record<ActivityId, readonly ActivitySocialReward[]>> = {
  tari_gelombang: [
    { npcId: 'uni_rahmi', winDelta: 5.0, finishDelta: 2.5, memoryLabel: 'latihan Tari Gelombang' },
    { npcId: 'nisa', winDelta: 3.0, finishDelta: 1.5, memoryLabel: 'latihan Tari Gelombang' },
  ],
  pacu_kabau: [
    { npcId: 'mak_darman', winDelta: 5.0, finishDelta: 2.5, memoryLabel: 'lomba Pacu Kabau' },
  ],
  landik: [
    { npcId: 'rehan', winDelta: 5.0, finishDelta: 2.5, memoryLabel: 'adu lenggok layangan Malandik' },
  ],
  silek: [
    { npcId: 'mak_sati', winDelta: 5.0, finishDelta: 2.5, memoryLabel: 'latihan Silek' },
  ],
  sipak_tekong: [
    { npcId: 'diki', winDelta: 4.0, finishDelta: 2.0, memoryLabel: 'bermain Sipak Tekong' },
    { npcId: 'farel', winDelta: 3.0, finishDelta: 1.5, memoryLabel: 'bermain Sipak Tekong' },
  ],
  nanam_padi: [
    { npcId: 'mak_darman', winDelta: 3.0, finishDelta: 3.0, memoryLabel: 'menyetor hasil panen ke Rangkiang' },
  ],
};

function formatNpcLabel(npcId: string): string {
  return getNpcProfile(npcId)?.name ?? npcId;
}

export function awardActivitySocialBonus(
  activityId: ActivityId,
  won: boolean,
  summary?: string
): string[] {
  const rewards = ACTIVITY_SOCIAL_REWARDS[activityId];
  if (!rewards || rewards.length === 0) return [];

  const toasts: string[] = [];
  for (const r of rewards) {
    if (!hasKnownIdentity(r.npcId) || isFamilyNpc(r.npcId)) continue;
    const delta = won ? r.winDelta : r.finishDelta;
    const outcome = won ? 'berhasil/menang' : 'selesai';
    const mem = `Rizal ${outcome} ${r.memoryLabel} bersama ${formatNpcLabel(r.npcId)} pada hari ke-${gameState.day}.`;
    const before = socialState.getState(r.npcId).friendship;
    const after = socialState.applyActivityBonus(r.npcId, delta, mem).friendship;
    if (summary) {
      socialState.addWitnessedEvent(r.npcId, summary);
    }
    if (after > before) toasts.push(`${formatNpcLabel(r.npcId)} +${(after - before).toFixed(1)}`);
  }
  return toasts;
}

export function applyMainQuestRewards(mq: MainQuestDef): string[] {
  const toasts: string[] = [];
  if (mq.rewardMoney) {
    gameState.addMoney(mq.rewardMoney);
  }
  if (mq.targetNpcIds?.length) {
    for (const npcId of mq.targetNpcIds) {
      if (!hasKnownIdentity(npcId) || isFamilyNpc(npcId)) continue;
      const delta = 4.0;
      const mem = `Rizal menuntaskan misi utama "${mq.title}" bersama ${formatNpcLabel(npcId)} pada hari ke-${gameState.day}.`;
      socialState.applyActivityBonus(npcId, delta, mem, true);
      toasts.push(`${formatNpcLabel(npcId)} +${delta.toFixed(1)}`);
    }
  }
  return toasts;
}

export function applySideQuestRewards(sq: SideQuestDef): string[] {
  const extras: string[] = [];
  if (sq.rewardMoney) {
    gameState.addMoney(sq.rewardMoney);
    extras.push(`+Rp ${sq.rewardMoney.toLocaleString('id-ID')}`);
  }
  if (sq.rewardMakanan) {
    gameState.addMakanan(sq.rewardMakanan);
    extras.push(`+${sq.rewardMakanan} Makanan`);
  }
  if (sq.rewardStamina) {
    gameState.restoreStamina(sq.rewardStamina);
    extras.push(`+${sq.rewardStamina} Stamina`);
  }
  if (sq.rewardFriendship && !isFamilyNpc(sq.npcId) && hasKnownIdentity(sq.npcId)) {
    const mem = `Rizal menyelesaikan tugas "${sq.title}" untuk ${formatNpcLabel(sq.npcId)} pada hari ke-${gameState.day}.`;
    socialState.applyActivityBonus(sq.npcId, sq.rewardFriendship, mem, true);
    extras.push(`Relasi ${formatNpcLabel(sq.npcId)} +${sq.rewardFriendship.toFixed(1)}`);
  }
  return extras;
}
