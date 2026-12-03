// =============================================================
// 地域貢献ページ  #contrib
//  街のためのプロジェクトにお金を出すと、お礼に自販機の柄がもらえる（上から順に開く）
// =============================================================
import { DONATIONS, PATTERNS, findRegion, fmtMoney } from '../config.js';
import { balance } from '../money.js';
import { donate, nextDonation } from '../actions.js';
import { machineSVG } from '../render/art.js';
import { icon } from '../icons.js';
import { esc } from '../util.js';
import { toast, confirmDialog } from '../ui.js';
import { pageHead, regionChip } from './parts.js';
import { se } from '../audio.js';

const sample = (pattern, color) => machineSVG({ name: '', modelId: 'standard', color, pattern, upgrades: {}, slots: Array.from({ length: 8 }, () => ({ item: null, stock: 0, price: 0 })) }, { compact: true });

export function render(s) {
  const rid = s.region || 'jp', R = findRegion(rid);
  const list = DONATIONS.filter((d) => d.region === rid);
  const next = nextDonation(s, rid);
  const done = list.filter((d) => (s.donations || []).includes(d.id)).length;
  const rows = list.map((d) => {
    const p = PATTERNS.find((x) => x.id === d.pattern);
    const isDone = (s.donations || []).includes(d.id), isNext = next?.id === d.id;
    const short = isNext && balance(s, rid) < d.cost;
    return `<li class="ct-row ${isDone ? 'done' : isNext ? 'next' : 'later'}">
      <span class="ct-art">${isDone || isNext ? sample(d.pattern, '#4aa8f0') : `<span class="ct-lock">${icon('lock')}</span>`}</span>
      <span class="ct-main">
        <b>${esc(d.name)}</b>
        <small>${isDone || isNext ? esc(d.desc) : '前のプロジェクトを終えると開きます'}</small>
        <span class="ct-reward">${icon('star')}お礼：柄「${isDone || isNext ? esc(p.name) : '？？？'}」</span>
      </span>
      ${isDone ? `<em class="ct-done">${icon('check')}協力済み</em>`
        : isNext ? `<button class="buy-btn ct-btn" data-donate="${d.id}" ${short ? 'disabled' : ''}>${short ? `あと${fmtMoney(rid, d.cost - balance(s, rid))}` : `${fmtMoney(rid, d.cost)}で協力`}</button>`
          : `<span class="ct-cost">${fmtMoney(rid, d.cost)}</span>`}
    </li>`;
  }).join('');
  return `${pageHead({ title: '地域貢献', ic: 'star', back: '#shop', right: regionChip(s) })}
  <p class="ovs-lead">${esc(R.name)}の街のためのプロジェクトに協力すると、お礼に自販機の柄がもらえます。もらった柄は、自販機の購入や塗り替えで選べます。</p>
  <section class="wcard">
    <h2 class="wtitle">${icon('star')}${esc(R.name)}のプロジェクト<small class="ct-count">${done}/${list.length}</small></h2>
    <ul class="ct-list">${rows}</ul>
  </section>`;
}

export function mount(el) {
  el.querySelectorAll('[data-donate]').forEach((b) => b.addEventListener('click', async () => {
    const d = DONATIONS.find((x) => x.id === b.dataset.donate);
    if (!(await confirmDialog({ title: `「${d.name}」に協力しますか？`, body: `${fmtMoney(d.region, d.cost)} を支払います。`, ok: '協力する' }))) return;
    const p = donate(d.id);
    if (p) { se('success'); toast(`ありがとうございます！ 柄「${p.name}」をもらいました`); } else se('error');
  }));
}

