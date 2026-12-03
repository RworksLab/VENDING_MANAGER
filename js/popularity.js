// 商品の人気（新発売ブーム・飽き・再ブーム・今週の流行）。数値は config.js の POP
import { POP, findGenre } from './config.js';

const DAY = 86400e3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** 週の番号（月曜はじまり） */
const weekIndex = (at) => {
  const d = new Date(at); d.setHours(0, 0, 0, 0);
  const mon = d.getTime() - ((d.getDay() + 6) % 7) * DAY;
  return Math.round(mon / (7 * DAY));
};
/** 今週の流行ジャンル（週ごとに順番に入れ替わる。毎週同じにならないよう並びを少し崩す） */
export function trendAt(at = Date.now()) {
  const w = weekIndex(at), list = POP.trendGenres;
  const genre = list[(w * 3) % list.length];
  const d = new Date(at); d.setHours(0, 0, 0, 0);
  const end = new Date(d.getTime() + (6 - ((d.getDay() + 6) % 7)) * DAY);
  return { genre, name: findGenre(genre).name, until: `${end.getMonth() + 1}/${end.getDate()}` };
}

/** 再ブーム中か */
export const reboomOf = (p, at = Date.now()) => (p.reboomUntil || 0) > at;

/** 人気の内訳と合計 */
// opt.buzz：SNSでバズり中（新発売のように人気が100になる）
export function popularityParts(p, at = Date.now(), { buzz = false } = {}) {
  const boom = Math.round(p.boom || 0);
  const fatigue = Math.round(p.fatigue || 0);
  const reboom = reboomOf(p, at) ? POP.reboomBonus : 0;
  const trend = trendAt(at).genre === p.genre ? POP.trendBonus : 0;
  const base = clamp(50 + boom - fatigue + reboom + trend, 5, 100);
  return { boom, fatigue, reboom, trend, buzz: buzz ? 100 - base : 0, buzzing: buzz, total: buzz ? 100 : base };
}
export const popularityOf = (p, at, opt) => popularityParts(p, at, opt).total;
/** 人気 → 売れ行きの倍率 */
export const popFactor = (pop) => 0.6 + pop / 125;

/** 新しく開発した商品のブームの大きさ（同じジャンルを続けて出すと小さくなる） */
export function launchBoom(products, genre, now = Date.now()) {
  const last = Math.max(0, ...products.filter((p) => p.genre === genre && !p.sample).map((p) => p.createdAt || 0));
  const days = (now - last) / DAY;
  return Math.round(POP.launch * clamp(days / POP.launchCooldownDays, 0.3, 1));
}

/** 売れたときに呼ぶ：ブームが薄れて飽きがたまる */
export function onSold(p, n) {
  p.boom = Math.max(0, (p.boom || 0) - n / POP.launchUnits);
  p.fatigue = Math.min(POP.fatigueMax, (p.fatigue || 0) + n / POP.fatigueUnits);
}

/** 日付が変わったときに呼ぶ：飽きの回復と再ブームの抽選。再ブームした商品を返す */
export function onNewDay(st, at) {
  for (const p of st.products) p.fatigue = Math.max(0, (p.fatigue || 0) - POP.fatigueRecover);
  if (Math.random() >= POP.reboomChance) return null;
  const cands = st.products.filter((p) => !reboomOf(p, at) && at - (p.createdAt || 0) >= POP.reboomMinAgeDays * DAY
    && popularityOf(p, at) < POP.reboomBelow && (p.sold || 0) > 0);
  if (!cands.length) return null;
  const p = cands[Math.floor(Math.random() * cands.length)];
  p.reboomUntil = at + POP.reboomDays * DAY;
  return p;
}
