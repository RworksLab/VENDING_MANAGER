// =============================================================
// 地域ごとのお金と為替
//  日本：s.money（円）／ハワイ：s.regions.hi.wallet（ドル）
//  レートは日付から決まる（同じ日なら誰がいつ見ても同じ）。基準レートのまわりを毎日ゆれる
// =============================================================
import { FX, findRegion, regionOf, LOCATIONS } from './config.js';

const DAY = 86400e3;
const start = Date.parse(`${FX.startDate}T00:00:00`);
const dayIndex = (at) => Math.floor((new Date(at).setHours(12, 0, 0, 0) - start) / DAY);

// ---------- 地域の状態 ----------
/** 地域ごとの保存データ（ハワイなど）。なければ作る */
export function regionBox(st, rid) {
  st.regions ||= {};
  return (st.regions[rid] ||= { open: false, unlocked: [], wallet: 0, totalSales: 0, upkeepDue: null });
}
/** 海外の日ごとの収支（直近14日だけ残す）。update の中で使う */
export function regionDay(st, rid, key) {
  const b = regionBox(st, rid), days = (b.days ||= {});
  if (!days[key]) {
    days[key] = { sales: 0, units: 0, cost: 0, upkeep: 0 };
    Object.keys(days).sort().slice(0, -14).forEach((k) => delete days[k]);
  }
  return days[key];
}
const r2 = (v) => Math.round(v * 100) / 100;
/** 海外の数字を足す（update の中で使う） */
export function addRegionStat(st, rid, key, field, v) {
  const d = regionDay(st, rid, key);
  d[field] = r2(d[field] + v);
}
export const regionOpen = (s, rid) => rid === 'jp' || !!s.regions?.[rid]?.open;
/** 解放済みの設置場所 */
export const unlockedIn = (s, rid) => (rid === 'jp' ? s.unlockedLocations : s.regions?.[rid]?.unlocked || []);
/** その地域の累計売上（その地域のお金） */
export const regionSales = (s, rid) => (rid === 'jp' ? s.stats.totalSales : s.regions?.[rid]?.totalSales || 0);
/** 国内の場所をすべて解放したか（海外進出の条件） */
export const allJapanOpen = (s) => LOCATIONS.every((l) => s.unlockedLocations.includes(l.id));

// ---------- お金 ----------
export const balance = (s, rid) => (rid === 'jp' ? s.money : s.regions?.[rid]?.wallet || 0);
/** 支払い（update の中で使う） */
export function spend(st, rid, amt) {
  if (rid === 'jp') st.money -= amt;
  else { const b = regionBox(st, rid); b.wallet = Math.round((b.wallet - amt) * 100) / 100; }
}
/** 受け取り（update の中で使う） */
export function earn(st, rid, amt) { spend(st, rid, -amt); }
/** 設置場所から、その自販機のお金の地域 */
export const ridOf = (locId) => regionOf(locId).id;

// ---------- 為替 ----------
// 日付と通貨から決まる乱数（標準正規分布）
function gauss(seed) {
  let h = 2166136261;
  for (const ch of seed) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  const u = ((h >>> 0) % 100000 + 0.5) / 100000;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  const v = ((h >>> 0) % 100000 + 0.5) / 100000;
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
const walks = {};
function offsetOn(cur, d) {
  const w = (walks[cur] ||= [0]);
  for (let i = w.length; i <= d; i++) w.push(FX.revert * w[i - 1] + FX.vol * gauss(`${cur}:${i}`));
  return w[Math.max(0, d)];
}
/** その日のレート（1単位あたりの円）。日本は 1 */
export function rateOf(rid, at = Date.now()) {
  const r = findRegion(rid);
  return rid === 'jp' ? 1 : r.rate * Math.exp(offsetOn(r.cur, dayIndex(at)));
}
/** 直近 days 日のレート（古い順） */
export const rateHistory = (rid, days = 30, at = Date.now()) => Array.from({ length: days }, (_, i) => rateOf(rid, at - (days - 1 - i) * DAY));
/** 基準レートと比べた今の状態 */
export function rateMood(rid, at = Date.now()) {
  const diff = rateOf(rid, at) / findRegion(rid).rate - 1;
  return { diff, word: diff > 0.02 ? '円安' : diff < -0.02 ? '円高' : 'ふつう' };
}
