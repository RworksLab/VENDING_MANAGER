// =============================================================
// 確認用メニュー：preview.json があるとき（確認用の公開だけ）に出る
//  本番には preview.json を置かないので、何も表示されない
// =============================================================
import { getState, update, makeProduct, makeMachine, snapshotOf } from './state.js';
import { LOCATIONS } from './config.js';
import { toast } from './ui.js';

/** ハワイに進出できるところまで一気に進める */
function jumpToHawaii() {
  update((s) => {
    s.tutorial = { step: 'done' };
    const mk = (o) => makeProduct({ container: 'pet', volume: 500, temp: 'cold', taste: { sweet: 1, bitter: 0, refresh: 2, sour: 0 }, label: {}, price: 140, ...o });
    if (s.products.length < 4) {
      s.products = [
        mk({ name: '緑茶', genre: 'tea', color: '#2f9e44' }),
        mk({ name: 'コーラ', genre: 'soda', container: 'can', volume: 350, color: '#e8453c', label: { template: 'stripe' } }),
        mk({ name: '天然水', genre: 'water', color: '#4fb3e8', price: 120, label: { template: 'band' } }),
        mk({ name: 'オレンジ', genre: 'juice', color: '#ff9f1c' }),
        mk({ name: 'ブラック', genre: 'coffee', container: 'can', volume: 185, color: '#5b3a29' }),
        mk({ name: 'エナジー', genre: 'energy', container: 'can', volume: 250, color: '#7bd23a' }),
      ];
    }
    for (const p of s.products) {
      const key = `${p.id}@${p.rev}`;
      s.warehouse[key] = { qty: 400, snap: snapshotOf(p), unitCost: p.unitCost };
    }
    s.unlockedLocations = LOCATIONS.map((l) => l.id);
    if (!s.machines.length) {
      LOCATIONS.slice(0, 3).forEach((l, i) => {
        const m = makeMachine({ name: `${i + 1}号機`, locationId: l.id, modelId: 'standard' });
        m.slots.forEach((sl, k) => { const p = s.products[k % s.products.length]; sl.item = snapshotOf(p); sl.stock = 10; sl.price = p.price; });
        s.machines.push(m);
      });
    }
    s.money = Math.max(s.money, 6000000);
    s.stats.totalSales = Math.max(s.stats.totalSales, 3000000);
    s.achievements ||= { claimed: [], notified: [] };
    s.achievements.chapterClaimed = [...new Set([...(s.achievements.chapterClaimed || []), 1])];
  });
  location.hash = '#shop';
  toast('ハワイ進出権を買えるところまで進めました');
}

export async function initPreview() {
  try {
    const r = await fetch(`preview.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) return;
  } catch { return; }
  const box = document.createElement('div');
  box.className = 'pv-menu';
  box.innerHTML = `<button type="button" class="pv-toggle">確認用</button>
    <div class="pv-body" hidden>
      <button type="button" data-pv="hawaii">ハワイ直前まで進める</button>
      <button type="button" data-pv="money">円 +100万・ドル +$5,000</button>
      <button type="button" data-pv="time">6時間進める</button>
      <button type="button" data-pv="reset">最初からやり直す</button>
    </div>`;
  document.body.appendChild(box);
  const body = box.querySelector('.pv-body');
  box.querySelector('.pv-toggle').addEventListener('click', () => { body.hidden = !body.hidden; });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pv]');
    if (!b) return;
    body.hidden = true;
    if (b.dataset.pv === 'hawaii') jumpToHawaii();
    if (b.dataset.pv === 'money') { update((s) => { s.money += 1000000; if (s.regions?.hi?.open) s.regions.hi.wallet += 5000; }); toast('お金を増やしました'); }
    if (b.dataset.pv === 'time') {
      update((s) => { s.clock.lastSimAt -= 6 * 3600e3; });
      const sim = await import('./sim.js');
      sim.runSimulation(Date.now());
      toast('6時間分の販売を進めました');
    }
    if (b.dataset.pv === 'reset' && confirm('データを消して最初からやり直しますか？')) {
      localStorage.clear();
      location.hash = '#home';
      location.reload();
    }
  });
  window.__pv = { getState };
}
