import { update, getState } from '../state.js';
import { CONTAINERS, TEMPS, TASTES, findGenre, findRegion } from '../config.js';
import { buzzRegions } from '../events.js';
import { drinkSVG } from '../render/art.js';
import { yen, esc } from '../util.js';
import { icon } from '../icons.js';
import { pageHead } from './parts.js';
import { popularityParts, trendAt, reboomOf } from '../popularity.js';
import { POP } from '../config.js';
import { openSheet, closeSheet, confirmDialog, toast } from '../ui.js';
import { startNewFrom, draftImages } from './productEdit.js';
import { collectGarbage } from '../images.js';
import { se } from '../audio.js';

const spec = (p) => `${findGenre(p.genre).name}・${CONTAINERS[p.container].name} ${p.volume}ml`;

// 人気の状態を表すタグ（いちばん目立つもの1つ）
function popTag(p, pp) {
  if (pp.buzzing) return '<em class="ptag buzz">バズり中</em>';
  if (pp.reboom) return '<em class="ptag reboom">再ブーム</em>';
  if (pp.boom >= 5) return '<em class="ptag new">新発売</em>';
  if (pp.trend) return '<em class="ptag trend">流行</em>';
  if (pp.fatigue >= 10) return '<em class="ptag tired">飽き気味</em>';
  return '';
}
const popClass = (v) => (v >= 70 ? 'hot' : v >= 45 ? 'mid' : 'low');

export function render(s) {
  const tr = trendAt();
  const cards = s.products.map((p) => {
    const pp = popularityParts(p, Date.now(), { buzz: buzzRegions(s, p).length > 0 });
    return `
    <button class="pcard" data-pid="${p.id}">
      <div class="pcard-art ${p.temp}">${drinkSVG(p)}<span class="tdot ${p.temp}">${TEMPS[p.temp]}</span>${popTag(p, pp)}</div>
      <b class="pcard-name">${esc(p.name)}</b>
      <span class="pcard-foot"><span class="pcard-price">${yen(p.price)}</span><span class="pcard-pop ${popClass(pp.total)}">${icon('star')}${pp.total}</span></span>
    </button>`;
  }).join('');

  return `
  ${pageHead({ title: '商品開発', ic: 'cup', right: `<span class="loc-pill">${s.products.length}品</span>` })}
  <div class="trend-bar"><span class="trend-ic">${icon('star')}</span><span><small>今週の流行（${tr.until}まで）</small><b>${tr.name}</b></span><em>人気 +${POP.trendBonus}</em></div>
  <div class="pgrid">
    <a class="pcard add" href="#product-new"><span class="add-ic">${icon('flask')}</span><b>新しく開発</b></a>
    ${cards}
  </div>`;
}

export function mount(el) {
  el.querySelectorAll('[data-pid]').forEach((b) => b.addEventListener('click', () => showDetail(b.dataset.pid)));
}

function showDetail(id) {
  const s = getState();
  const p = s.products.find((x) => x.id === id);
  if (!p) return;
  const margin = p.price - p.unitCost;
  const onShelf = s.machines.some((m) => m.slots.some((sl) => sl.item?.productId === p.id));
  openSheet(`
    <div class="pd">
      <div class="pd-art ${p.temp}">${drinkSVG(p)}</div>
      <div class="pd-head">
        <h2 class="sheet-title">${esc(p.name)}</h2>
        <div class="pd-tags"><span class="tdot ${p.temp}">${TEMPS[p.temp]}</span><span class="pill">${spec(p)}</span></div>
        <div class="pd-nums">
          <span><small>仕入れ</small>${yen(p.unitCost)}</span>
          <span><small>価格</small>${yen(p.price)}</span>
          <span><small>利益</small><b class="${margin < 0 ? 'warn-t' : 'ok-t'}">${yen(margin)}</b></span>
        </div>
      </div>
    </div>
    <div class="taste">${TASTES.map((t) => `<div><span>${t.name}</span><i>${[0, 1, 2].map((k) => `<b class="${p.taste[t.id] > k ? 'on' : ''}"></b>`).join('')}</i></div>`).join('')}</div>
    <div class="pd-stats">
      <span>${icon('bottle')}<b>${p.sold}</b>本</span>
      <span>${icon('yen')}<b>${yen(p.revenue)}</b></span>
    </div>
    ${popDetail(p)}
    <div class="icon-btns">
      <button class="ibtn" data-edit>${icon('edit')}編集</button>
      <button class="ibtn" data-dup>${icon('copy')}複製</button>
      <button class="ibtn danger" data-del>${icon('trash')}削除</button>
    </div>`, {
    onMount(sheet) {
      sheet.querySelector('[data-edit]').addEventListener('click', () => { closeSheet(); location.hash = `#product-edit-${p.id}`; });
      sheet.querySelector('[data-dup]').addEventListener('click', () => { closeSheet(); startNewFrom(p); location.hash = '#product-new'; });
      sheet.querySelector('[data-del]').addEventListener('click', async () => {
        closeSheet();
        const ok = await confirmDialog({
          title: `「${p.name}」を削除しますか？`,
          body: onShelf ? '自販機に並んでいる分と販売履歴はそのまま残ります。商品一覧からのみ削除され、元に戻せません。' : '商品一覧から削除します。元に戻せません。',
          ok: '削除する', danger: true,
        });
        if (!ok) return;
        update((st) => {
          st.products = st.products.filter((x) => x.id !== p.id);
          // 倉庫在庫・陳列中の商品はスナップショット付きで保持されるため削除しない
          collectGarbage(st, draftImages());
        });
        se('recall');
        toast('商品を削除しました');
      });
    },
  });
}

// 人気の内訳（詳細シート）
function popDetail(p) {
  const s = getState(), where = buzzRegions(s, p);
  const pp = popularityParts(p, Date.now(), { buzz: where.length > 0 });
  const left = reboomOf(p) ? Math.max(1, Math.ceil((p.reboomUntil - Date.now()) / 86400e3)) : 0;
  const rows = [
    pp.buzzing ? ['SNSでバズり', pp.buzz ? `+${pp.buzz}` : '', 'up', `${s.regions?.hi?.open ? `${where.map((r) => findRegion(r).name).join('・')}で` : ''}話題になっていて、人気が100です`] : null,
    pp.boom ? ['新発売ブーム', `+${pp.boom}`, 'up', '売れるほど落ち着きます'] : null,
    pp.reboom ? ['再ブーム', `+${pp.reboom}`, 'up', `あと${left}日`] : null,
    pp.trend ? ['今週の流行', `+${pp.trend}`, 'up', `${trendAt().name}が流行中`] : null,
    pp.fatigue ? ['飽き', `−${pp.fatigue}`, 'down', '売れるほどたまり、毎日少しずつ戻ります'] : null,
  ].filter(Boolean);
  return `<div class="pop-box">
    <div class="pop-head"><span>人気</span><b class="${popClass(pp.total)}">${pp.total}</b><span class="pop-bar"><i class="${popClass(pp.total)}" style="width:${pp.total}%"></i></span></div>
    ${rows.length ? `<ul class="pop-rows">${rows.map(([a, v, c, n]) => `<li><span>${a}<small>${n}</small></span><b class="${c}">${v}</b></li>`).join('')}</ul>` : '<p class="pop-none">ふつうの人気です。人気が落ちた商品は、ときどき再ブームが起きます</p>'}
  </div>`;
}
