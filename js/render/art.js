// =============================================================
// 商品・自販機・街並みの SVG 描画（イラスト調：紺の輪郭線＋フラット塗り）
// =============================================================
import { MACHINE_MODELS, regionOf, fmtMoney } from '../config.js';
import { esc, num } from '../util.js';
import { getImage } from '../images.js';

export const OUTLINE = '#2b3a67';
let seq = 0;
const nid = () => `a${(++seq).toString(36)}_`;   // 末尾の _ で、接尾辞付きの ID と重ならないようにする

// ---------- 色 ----------
const rgb = (hex) => { const h = (hex || '#888888').replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
export function shade(hex, amt) {
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  return '#' + rgb(hex).map((c) => Math.round(c + (t - c) * p).toString(16).padStart(2, '0')).join('');
}
export function isLight(hex) {
  const [r, g, b] = rgb(hex).map((c) => c / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
}

// ---------- ジャンルのアイコン（中心 0,0 / 約 16px） ----------
function genreIcon(genre, c) {
  switch (genre) {
    case 'water': return `<path d="M0 -8C3 -4 6 -1 6 2.5a6 6 0 0 1-12 0C-6 -1-3 -4 0 -8z" fill="${c}"/><path d="M-3 2a3 3 0 0 0 2 3" stroke="#fff" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;
    case 'tea': return `<path d="M-6 6C-6 -2 -1 -7 7 -7C7 1 2 6-6 6z" fill="${c}"/><path d="M-5 5 4 -4" stroke="#fff" stroke-width="1.3" stroke-linecap="round"/>`;
    case 'coffee': return `<ellipse rx="5.2" ry="7.4" fill="${c}" transform="rotate(30)"/><path d="M-2.5 -5.5C1 -2-2 2 2.5 5.5" stroke="#fff" stroke-width="1.3" fill="none" stroke-linecap="round"/>`;
    case 'soda': return `<circle cx="-2.5" cy="2.5" r="4" fill="${c}"/><circle cx="3.5" cy="-3" r="3" fill="${c}"/><circle cx="-3" cy="-5" r="1.8" fill="${c}"/><circle cx="-3.6" cy="1.4" r="1.2" fill="#fff"/>`;
    case 'juice': return `<circle r="7" fill="${c}"/><circle r="5" fill="#fff" opacity=".85"/>${[0, 60, 120].map((a) => `<line x1="0" y1="-5" x2="0" y2="5" stroke="${c}" stroke-width="1.2" transform="rotate(${a})"/>`).join('')}`;
    case 'energy': return `<path d="M2 -8 -5 1h4.5L-2 8 5 -1H0.5z" fill="${c}"/>`;
    case 'sweet': return `<path d="M0 7-6 1a3.8 3.8 0 0 1 6-5 3.8 3.8 0 0 1 6 5z" fill="${c}"/>`;
    default: return `<path d="M0 -7 2 -2.2 7.2 -2.2 3 1 4.6 6.4 0 3.2-4.6 6.4-3 1-7.2 -2.2-2 -2.2z" fill="${c}"/>`;
  }
}

// ---------- ラベル柄（c：ラベルの色、c2：サブカラー） ----------
function pattern(tpl, x, y, w, h, c, c2) {
  let s = '';
  switch (tpl) {
    case 'band': return `<rect x="${x}" y="${y + h * 0.32}" width="${w}" height="${h * 0.36}" fill="${c}"/>`;
    case 'stripe':
      for (let i = -h; i < w + h; i += 9) s += `<path d="M${x + i} ${y + h}L${x + i + h} ${y}" stroke="${c}" stroke-width="3"/>`;
      return s;
    case 'dots':
      for (let yy = y + 5, r = 0; yy < y + h; yy += 8, r++)
        for (let xx = x + 4 + (r % 2) * 4; xx < x + w; xx += 8) s += `<circle cx="${xx}" cy="${yy}" r="2" fill="${c}"/>`;
      return s;
    case 'split': return `<path d="M${x} ${y + h * 0.75}L${x + w} ${y + h * 0.25}V${y + h}H${x}Z" fill="${c}"/>`;
    case 'circle': return `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="${Math.min(w, h) * 0.38}" fill="${c}"/>`;
    case 'check':
      for (let yy = y, r = 0; yy < y + h; yy += 6, r++)
        for (let xx = x + (r % 2) * 6; xx < x + w; xx += 12) s += `<rect x="${xx}" y="${yy}" width="6" height="6" fill="${c}" opacity=".85"/>`;
      return s;
    case 'wave': return `<path d="M${x} ${y + h * 0.55}q${w / 4} -7 ${w / 2} 0t${w / 2} 0V${y + h}H${x}Z" fill="${c}"/>`;
    case 'heart':
      for (let yy = y + 6, r = 0; yy < y + h + 6; yy += 11, r++)
        for (let xx = x + 3 + (r % 2) * 7; xx < x + w + 4; xx += 14) s += `<path transform="translate(${xx} ${yy}) scale(.42)" d="M0 7-6 1a3.8 3.8 0 0 1 6-5 3.8 3.8 0 0 1 6 5z" fill="${c}"/>`;
      return s;
    case 'star':
      for (let yy = y + 6, r = 0; yy < y + h + 6; yy += 12, r++)
        for (let xx = x + 4 + (r % 2) * 7; xx < x + w + 4; xx += 14) s += `<path transform="translate(${xx} ${yy}) scale(.5)" d="M0 -7 2 -2.2 7.2 -2.2 3 1 4.6 6.4 0 3.2-4.6 6.4-3 1-7.2 -2.2-2 -2.2z" fill="${c}"/>`;
      return s;
    case 'border':
      for (let yy = y + 2; yy < y + h; yy += 8) s += `<rect x="${x}" y="${yy}" width="${w}" height="4" fill="${c}"/>`;
      return s;
    case 'leaf':
      for (let yy = y + 4, r = 0; yy < y + h + 6; yy += 12, r++)
        for (let xx = x + 2 + (r % 2) * 8; xx < x + w + 4; xx += 16)
          s += `<g transform="translate(${xx} ${yy}) rotate(-30)"><path d="M0 0C4 -5 10 -5 12 0C10 5 4 5 0 0Z" fill="${c}"/><path d="M1 0H11" stroke="${c2}" stroke-width=".8"/></g>`;
      return s;
    case 'lemon': {
      const cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) * 0.34;
      s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.8}" fill="${c2}"/>`;
      for (let a = 0; a < 360; a += 45) s += `<path d="M${cx} ${cy}L${(cx + Math.cos(a * Math.PI / 180) * r * 0.78).toFixed(1)} ${(cy + Math.sin(a * Math.PI / 180) * r * 0.78).toFixed(1)}" stroke="${c}" stroke-width="1.4"/>`;
      return s;
    }
    case 'two': return `<rect x="${x}" y="${y}" width="${w / 2}" height="${h}" fill="${c}"/><rect x="${x + w / 2}" y="${y}" width="${w / 2}" height="${h}" fill="${c2}"/>`;
    case 'fade':
      for (let i = 0; i < 6; i++) s += `<rect x="${x}" y="${(y + h - (i + 1) * h / 6).toFixed(1)}" width="${w}" height="${(h / 6 + 0.5).toFixed(1)}" fill="${c}" opacity="${(0.15 + i * 0.15).toFixed(2)}"/>`;
      return s;
    case 'tartan':
      for (let xx = x + 3; xx < x + w; xx += 9) s += `<rect x="${xx}" y="${y}" width="3" height="${h}" fill="${c}" opacity=".7"/>`;
      for (let yy = y + 3; yy < y + h; yy += 9) s += `<rect x="${x}" y="${yy}" width="${w}" height="3" fill="${c2}" opacity=".7"/>`;
      return s;
    case 'mountain':
      return `<path d="M${x} ${y + h}L${x + w * 0.35} ${y + h * 0.35}L${x + w * 0.55} ${y + h * 0.6}L${x + w * 0.75} ${y + h * 0.3}L${x + w} ${y + h * 0.7}V${y + h}Z" fill="${c}"/>
        <path d="M${x + w * 0.29} ${y + h * 0.43}L${x + w * 0.35} ${y + h * 0.35}L${x + w * 0.41} ${y + h * 0.43}ZM${x + w * 0.7} ${y + h * 0.37}L${x + w * 0.75} ${y + h * 0.3}L${x + w * 0.8} ${y + h * 0.38}Z" fill="${c2}"/>`;
    default: return '';
  }
}

// ---------- ラベルに重ねるアイコンと文字 ----------
const charW = (ch) => (/[\u0000-ÿ｡-ﾟ]/.test(ch) ? 0.7 : 1);   // 半角は全角の約 0.7 幅
const FONT = `font-weight="900" text-anchor="middle" font-family="'Hiragino Sans','Noto Sans JP',sans-serif"`;

/** 文字（スタイル付き）。範囲 x,y,w,h の中央に置く */
function labelText(l, chars, x, y, w, h) {
  const fill = l.textColor || '#ffffff', sub = l.subColor || '#ffffff';
  const style = l.textStyle || 'plain';
  const halo = isLight(fill) ? OUTLINE : '#ffffff';
  const vertical = l.textDir === 'v';
  const pad = style === 'box' || style === 'ribbon' ? 3 : 0;
  let fs, cx = x + w / 2, cy = y + h / 2, bw, bh, body;
  if (vertical) {
    const cs = chars.map((c) => (c === 'ー' || c === '-' || c === '－' ? '｜' : c));
    fs = Math.min((w - pad * 2) * 0.62, (h - 4 - pad * 2) / cs.length, 14);
    bw = fs * 1.35; bh = fs * cs.length + fs * 0.4;
    const top = cy - (fs * cs.length) / 2;
    body = (a) => cs.map((c, i) => `<text x="${cx}" y="${(top + fs * (i + 0.86)).toFixed(1)}" font-size="${fs.toFixed(1)}" ${FONT} ${a}>${esc(c)}</text>`).join('');
  } else {
    const units = chars.reduce((a, c) => a + charW(c), 0);
    fs = Math.min((w - 4 - pad * 2) / units, h * 0.7, 14);
    bw = Math.min(w - 2, units * fs + fs * 0.6); bh = fs * 1.5;
    body = (a) => `<text x="${cx}" y="${(cy + fs * 0.36).toFixed(1)}" font-size="${fs.toFixed(1)}" ${FONT} ${a}>${esc(chars.join(''))}</text>`;
  }
  const plain = `fill="${fill}" stroke="${halo}" stroke-width="${(fs * 0.14).toFixed(2)}" paint-order="stroke" stroke-linejoin="round"`;
  switch (style) {
    case 'ribbon':   // サブカラーの帯の上に文字
      return (vertical
        ? `<rect x="${(cx - bw / 2).toFixed(1)}" y="${y - 2}" width="${bw.toFixed(1)}" height="${h + 4}" fill="${sub}"/>`
        : `<rect x="${x - 2}" y="${(cy - bh / 2).toFixed(1)}" width="${w + 4}" height="${bh.toFixed(1)}" fill="${sub}"/>`) + body(`fill="${fill}"`);
    case 'box': {    // 枠の中に文字。文字が明るい色なら枠は紺、暗い色なら白
      const boxBg = isLight(fill) ? OUTLINE : '#ffffff';
      return `<rect x="${(cx - bw / 2).toFixed(1)}" y="${(cy - bh / 2).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="2" fill="${boxBg}" stroke="${fill}" stroke-width="1.4"/>` + body(`fill="${fill}"`);
    }
    case 'slant': return `<g transform="rotate(${vertical ? -6 : -12} ${cx} ${cy})">${body(plain)}</g>`;
    case 'outline': return body(`fill="none" stroke="${fill}" stroke-width="${Math.max(0.8, fs * 0.09).toFixed(2)}"`);
    default: return body(plain);
  }
}

function labelDeco(item, x, y, w, h) {
  const l = item.label || {};
  const text = [...String(l.text || '').trim()];
  const showIcon = !!l.icon;
  if (!showIcon && !text.length) return '';
  const body = item.color || '#4aa8f0', lc = l.color || '#ffffff';
  // 無地（ラベル全体がラベルの色）のときは丸を本体の色にして見えるようにする
  const plainBg = l.mode !== 'image' && l.template === 'plain';
  const circle = plainBg ? body : lc, glyph = plainBg ? lc : body;
  let s = '';
  // 文字の入る範囲とアイコンの範囲を分ける
  let iy = y, ih = h, ty = y, th = h;
  if (showIcon && text.length) {
    if (l.textDir === 'v') { ih = Math.min(w * 0.75, h * 0.3); ty = y + ih; th = h - ih; }
    else { ih = h * 0.56; ty = y + ih; th = h - ih; }
  }
  if (showIcon) {
    const r = Math.min(w, ih) * (text.length ? 0.42 : 0.36), k = r / 9;
    s += `<circle cx="${x + w / 2}" cy="${iy + ih / 2}" r="${r}" fill="${circle}"/>
      <g transform="translate(${x + w / 2} ${iy + ih / 2}) scale(${k})">${genreIcon(item.genre, glyph)}</g>`;
  }
  if (text.length) s += labelText(l, text, x, ty, w, th);
  return s;
}

/** 中身の色（透明ボトル）。指定がなければジャンルから決める */
export const LIQUID_BY_GENRE = { water: '#d6f1fe', tea: '#b9c94e', coffee: '#6b4329', soda: '#e6f7ff', juice: '#ffa62b', sweet: '#fbe0ea', energy: '#f4d03a', other: '#cfe6c8' };

/** ラベルの範囲。pos：std（ふつう）/ high（上寄せ）/ low（下寄せ）/ full（全面）/ double（上下2本） */
function labelRects(pos, top, bottom, std) {
  const H = bottom - top;
  switch (pos) {
    case 'high': return [[top + H * 0.04, H * 0.44]];
    case 'low': return [[top + H * 0.5, H * 0.42]];
    case 'full': return [[top - 30, bottom - top + 34]];
    case 'double': { const h = H * 0.17; return [[top + H * 0.06, h], [bottom - H * 0.06 - h, h]]; }
    default: return [std];
  }
}

/** 商品1本。viewBox 0 0 60 130、下端揃え、内容量で高さが変わる */
export function drinkSVG(item, { cls = '' } = {}) {
  const id = nid();
  const l = item.label || {};
  const tpl = l.template || 'plain';
  const lc = l.color || '#fff', c2 = l.subColor || '#ffffff';
  const body = item.color || '#999';
  const pos = l.pos || 'std';
  const img = l.mode === 'image' ? getImage(l.image) : null;
  const hasText = !!String(l.text || '').trim();
  const pic = (x, y, w, h) => `<image href="${img}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>`;
  const o = `stroke="${OUTLINE}" stroke-width="2.4" stroke-linejoin="round"`;
  const ow = (w) => `stroke="${OUTLINE}" stroke-width="${w}" stroke-linejoin="round"`;   // 線の太さだけ変えたいとき
  const isCan = item.container === 'can';
  const clear = !isCan && !!l.clear;

  // 形
  let path, x, w, top, bottom, shoulder, H, std;
  if (isCan) {
    H = 48 + 60 * Math.min(1, item.volume / 350);
    top = 127 - H; x = 13; w = 34; bottom = 127; shoulder = top;
    // 上下がすぼまった缶：上は首（ネック）、下は底のふち
    const n = 4, nh = 6, bh = 4;
    path = `M${x + n} ${top}H${x + w - n}Q${x + w - n + 1} ${top} ${x + w - 1} ${top + nh - 1.5}Q${x + w} ${top + nh} ${x + w} ${top + nh + 2}V${bottom - bh - 1}Q${x + w} ${bottom - bh + 1} ${x + w - 2} ${bottom - 1}Q${x + w - 3} ${bottom} ${x + w - 5} ${bottom}H${x + 5}Q${x + 3} ${bottom} ${x + 2} ${bottom - 1}Q${x} ${bottom - bh + 1} ${x} ${bottom - bh - 1}V${top + nh + 2}Q${x} ${top + nh} ${x + 1} ${top + nh - 1.5}Q${x + n - 1} ${top} ${x + n} ${top}Z`;
    std = [top + nh + 4, H - nh - bh - 8];
  } else {
    H = 74 + 50 * Math.min(1, item.volume / 500);
    top = 127 - H; x = 12; w = 36; bottom = 127; shoulder = top + 24;
    path = `M24 ${top + 9}H36V${top + 13}C36 ${top + 17} 48 ${shoulder - 6} 48 ${shoulder + 5}V${top + H - 6}Q48 ${top + H} 42 ${top + H}H18Q12 ${top + H} 12 ${top + H - 6}V${shoulder + 5}C12 ${shoulder - 6} 24 ${top + 17} 24 ${top + 13}Z`;
    std = hasText ? [shoulder + (H - 24) * 0.08, (H - 24) * 0.64] : [shoulder + (H - 24) * 0.14, (H - 24) * 0.5];
  }
  const rects = labelRects(pos, isCan ? top + 2 : shoulder, isCan ? bottom - 2 : bottom, std);

  // 本体（透明ボトルは中身の色が透ける）
  const liquid = l.liquid || LIQUID_BY_GENRE[item.genre] || LIQUID_BY_GENRE.other;
  const base = clear
    ? `<path d="${path}" fill="#eef8fe"/><rect x="0" y="${shoulder - 4}" width="60" height="130" fill="${liquid}" opacity=".92"/>`
    : `<path d="${path}" fill="${body}"/>`;

  // ラベルの地：無地はラベルの色。柄なしは本体を少し明るく。透明ボトルでは本体の色がラベルの地になる
  const labelBg = tpl === 'plain' ? lc : clear ? body : tpl === 'none' ? shade(body, 0.25) : body;
  const drawBg = !isCan || clear || tpl === 'plain' || pos !== 'std';
  let label = '';
  for (const [ly, lh] of rects) {
    label += `${drawBg || img ? `<rect x="${x}" y="${ly}" width="${w}" height="${lh}" fill="${labelBg}"/>` : ''}
      ${img ? pic(x, ly, w, lh) : tpl === 'plain' ? '' : pattern(tpl, x, ly, w, lh, lc, c2)}
      ${pos === 'full' ? '' : `<path d="M${x} ${ly}h${w}M${x} ${ly + lh}h${w}" stroke="${OUTLINE}" stroke-width="1.4" opacity=".5"/>`}`;
  }
  // 文字・アイコンを置く範囲（上下2本のときは間、全面のときは胴の中ほど）
  const deco = pos === 'double' ? [rects[0][0] + rects[0][1], rects[1][0] - rects[0][0] - rects[0][1]]
    : pos === 'full' ? (isCan ? std : [shoulder + (H - 24) * 0.1, (H - 24) * 0.6]) : rects[0];
  label += labelDeco(item, x, deco[0], w, deco[1]);

  let s = `<defs><clipPath id="${id}"><path d="${path}"/></clipPath></defs>
    ${clear ? '' : base}
    <g clip-path="url(#${id})">${clear ? base : ''}${label}
      ${isCan ? `<rect x="${x}" y="${top}" width="${w}" height="8" fill="#dfe6ee"/><rect x="${x}" y="${bottom - 6}" width="${w}" height="6" fill="#dfe6ee"/>
        <path d="M${x} ${top + 8}h${w}M${x} ${bottom - 6}h${w}" stroke="${OUTLINE}" stroke-width="1.3" opacity=".55"/>
        <rect x="${x + w - 8}" y="${top}" width="4" height="${H}" fill="#000" opacity=".1"/>` : ''}
      <rect x="${x + 4.5}" y="${isCan ? top + 9 : shoulder}" width="4.5" height="${isCan ? H - 18 : H - 34}" rx="2.2" fill="#fff" opacity="${clear ? 0.75 : isCan ? 0.5 : 0.55}"/>
    </g>
    <path d="${path}" fill="none" ${o}/>`;
  s += isCan
    ? `<rect x="${x + 3}" y="${top - 2.5}" width="${w - 6}" height="4" rx="2" fill="#eef2f6" ${ow(1.6)}/>
       <path d="M${x + w / 2 - 5} ${top - 1}h7a2 2 0 0 1 0 3h-7z" fill="#c9d2de" stroke="${OUTLINE}" stroke-width="1" stroke-linejoin="round"/>`
    : `<rect x="22.5" y="${top}" width="15" height="10" rx="2.5" fill="${l.cap || shade(body, -0.15)}" ${ow(2)}/>`;
  return `<svg class="drink ${cls}" viewBox="0 0 60 130" role="img" aria-label="${esc(item.name)}">${s}</svg>`;
}

const inner = (svg) => svg.replace(/^<svg[^>]*>|<\/svg>$/g, '');

/** 角を同じ半径で丸めた多角形のパス（頂点は時計回りでも反時計回りでもよい） */
function roundedPoly(pts, r) {
  const n = pts.length;
  const at = (i) => pts[(i + n) % n];
  const toward = (p, q, d) => { const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy); const k = Math.min(d, len / 2) / len; return [p[0] + dx * k, p[1] + dy * k]; };
  let d = '';
  for (let i = 0; i < n; i++) {
    const p = at(i), a = toward(p, at(i - 1), r), b = toward(p, at(i + 1), r);
    d += `${i ? 'L' : 'M'}${a[0].toFixed(1)} ${a[1].toFixed(1)}Q${p[0]} ${p[1]} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
  }
  return d + 'Z';
}

/**
 * 自販機本体（左側面が見える立体イラスト）。強化による見た目の変化はなし。
 * 本体の外形は側面と前面を 1 本の輪郭で描き、角はすべて同じ半径で丸める。
 */
/** 本体の柄（色の上に重ねる塗り）。id + 'p' で参照する */
function patternDefs(id, pattern, base) {
  if (pattern === 'stripe') {
    return `<pattern id="${id}p" patternUnits="userSpaceOnUse" width="26" height="26" patternTransform="rotate(-35)">
      <rect width="26" height="26" fill="none"/><rect width="11" height="26" fill="#fff" opacity=".32"/></pattern>`;
  }
  if (pattern === 'metallic') {
    // 影は本体と同じ色相の濃い色で付け（黒を使わない）、白の硬い反射を斜めに入れて光沢を出す
    const dk = shade(base, -0.35);
    return `<linearGradient id="${id}p" x1="0" y1="0" x2="1" y2=".55">
      <stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".2" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff" stop-opacity=".85"/>
      <stop offset=".36" stop-color="#fff" stop-opacity=".85"/><stop offset=".36" stop-color="${dk}" stop-opacity=".12"/>
      <stop offset=".43" stop-color="${dk}" stop-opacity=".12"/><stop offset=".43" stop-color="#fff" stop-opacity=".7"/>
      <stop offset=".455" stop-color="#fff" stop-opacity=".7"/><stop offset=".455" stop-color="${dk}" stop-opacity="0"/>
      <stop offset=".82" stop-color="${dk}" stop-opacity=".4"/><stop offset=".93" stop-color="${dk}" stop-opacity=".25"/>
      <stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient>`;
  }
  const pat = (w, h, body, rot = 0) => `<pattern id="${id}p" patternUnits="userSpaceOnUse" width="${w}" height="${h}"${rot ? ` patternTransform="rotate(${rot})"` : ''}>${body}</pattern>`;
  if (pattern === 'dots') return pat(28, 28, '<circle cx="7" cy="7" r="5.5" fill="#fff" opacity=".5"/><circle cx="21" cy="21" r="5.5" fill="#fff" opacity=".5"/>');
  if (pattern === 'leaf') {
    const leaf = (x, y, r) => `<path d="M${x} ${y}q10 -14 22 -6q-6 14 -22 6z" fill="#fff" opacity=".42" transform="rotate(${r} ${x} ${y})"/><path d="M${x} ${y}q10 -4 20 -5" stroke="#fff" stroke-width="1.2" opacity=".6" fill="none" transform="rotate(${r} ${x} ${y})"/>`;
    return pat(44, 44, leaf(4, 18, -10) + leaf(24, 40, 20));
  }
  if (pattern === 'seigaiha') {
    const arcs = (cx, cy) => [12, 8, 4].map((r) => `<path d="M${cx - r} ${cy}a${r} ${r} 0 0 1 ${r * 2} 0" fill="none" stroke="#fff" stroke-width="1.6" opacity=".55"/>`).join('');
    return pat(24, 12, arcs(0, 12) + arcs(24, 12) + arcs(12, 6).replace(/opacity=".55"/g, 'opacity=".4"'));
  }
  if (pattern === 'sakura') {
    const flower = (x, y, s) => Array.from({ length: 5 }, (_, i) => `<ellipse cx="${x}" cy="${y - 5 * s}" rx="${3.4 * s}" ry="${5.4 * s}" fill="#ffd9e6" opacity=".85" transform="rotate(${i * 72} ${x} ${y})"/>`).join('') + `<circle cx="${x}" cy="${y}" r="${1.8 * s}" fill="#ff9fbd"/>`;
    return pat(48, 48, flower(12, 14, 1) + flower(36, 38, 0.8));
  }
  if (pattern === 'hibiscus') {
    const fl = (x, y) => Array.from({ length: 5 }, (_, i) => `<ellipse cx="${x}" cy="${y - 7}" rx="5" ry="7.5" fill="#fff" opacity=".55" transform="rotate(${i * 72} ${x} ${y})"/>`).join('') + `<circle cx="${x}" cy="${y}" r="2.6" fill="#ffd04a"/>`;
    return pat(56, 56, fl(14, 16) + fl(42, 44));
  }
  if (pattern === 'wave') return pat(40, 20, '<path d="M0 14q10 -12 20 0t20 0" stroke="#fff" stroke-width="3" fill="none" opacity=".5"/><path d="M0 6q10 -8 20 0t20 0" stroke="#fff" stroke-width="1.6" fill="none" opacity=".35"/>');
  if (pattern === 'tropical') {
    const mon = (x, y, r) => `<g transform="rotate(${r} ${x} ${y})"><path d="M${x} ${y}c-14 -4 -16 -22 0 -26c16 4 14 22 0 26z" fill="#2f9e64" opacity=".55"/><path d="M${x} ${y}v-25M${x} ${y - 8}l-7 -5M${x} ${y - 15}l7 -5M${x} ${y - 8}l7 -5" stroke="#fff" stroke-width="1.4" opacity=".6"/></g>`;
    return pat(52, 52, mon(14, 28, -20) + mon(40, 52, 25) + '<circle cx="40" cy="12" r="4" fill="#ffd04a" opacity=".7"/>');
  }
  if (pattern === 'gold') {
    return `<linearGradient id="${id}p" x1="0" y1="0" x2="1" y2=".55">
      <stop offset="0" stop-color="#fff6c8" stop-opacity=".75"/><stop offset=".2" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fffbe6" stop-opacity=".9"/>
      <stop offset=".36" stop-color="#fffbe6" stop-opacity=".9"/><stop offset=".36" stop-color="#8a5a00" stop-opacity=".12"/>
      <stop offset=".43" stop-color="#8a5a00" stop-opacity=".12"/><stop offset=".43" stop-color="#fff" stop-opacity=".75"/>
      <stop offset=".455" stop-color="#fff" stop-opacity=".75"/><stop offset=".455" stop-color="#8a5a00" stop-opacity="0"/>
      <stop offset=".82" stop-color="#8a5a00" stop-opacity=".35"/><stop offset="1" stop-color="#fff3c0" stop-opacity=".6"/></linearGradient>`;
  }
  return '';
}

export function machineSVG(machine, { compact = false, light = null } = {}) {   // light：'night' | 'evening'（設置場所の背景で灯りを付ける）
  const id = nid();
  const model = MACHINE_MODELS[machine.modelId];
  const cols = model.cols, rows = Math.ceil(machine.slots.length / cols);
  const B = machine.pattern === 'gold' ? '#d9a62e' : machine.color || model.color;   // ゴールドは色に関係なく全体を金色に
  const O = OUTLINE, sw = 'stroke-width="3" stroke-linejoin="round"';
  const R = 8;                                                     // 角の丸み：本体も部品もすべてこの値でそろえる
  const r = R;

  const D = 22;                                                    // 側面の奥行き
  const fx = 50, fw = 254, fy = 20;                                // 前面
  const wx = fx + 16, wy = fy + 68, ww = 196, cw = ww / cols, rowH = 98;
  const wh = rows * rowH + 10;
  const lowY = wy + wh + 14, bottom = lowY + 120;
  const W = 330, H = bottom + 34;

  // ---- 商品棚 ----
  let cells = '';
  for (let rr = 0; rr < rows; rr++) {
    const ry = wy + 6 + rr * rowH;
    cells += `<rect x="${wx}" y="${ry + 66}" width="${ww}" height="24" fill="#ffffff"/>
      <path d="M${wx} ${ry + 66}h${ww}M${wx} ${ry + 90}h${ww}" stroke="${O}" stroke-width="2"/>`;
    for (let c = 0; c < cols; c++) {
      const slot = machine.slots[rr * cols + c];
      if (!slot) continue;
      const cx = wx + c * cw, mid = cx + cw / 2;
      const out = slot.item && slot.stock === 0;
      if (slot.item) {
        cells += `<g opacity="${out ? 0.35 : 1}"><svg x="${cx + 3}" y="${ry}" width="${cw - 6}" height="66" viewBox="0 0 60 130" preserveAspectRatio="xMidYMax meet">${inner(drinkSVG(slot.item))}</svg></g>`;
        cells += `<rect x="${mid - 20}" y="${ry + 70}" width="40" height="16" rx="${R}" fill="${out ? '#e5484d' : '#3b4466'}"/>
          ${compact ? '' : `<text x="${mid}" y="${ry + 82}" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">${out ? '売切' : regionOf(machine.locationId).dec ? fmtMoney(regionOf(machine.locationId).id, slot.price) : `${num(slot.price)}円`}</text>`}`;
      } else {
        cells += `<rect x="${cx + 10}" y="${ry + 14}" width="${cw - 20}" height="48" rx="${R}" fill="none" stroke="#9fb3c8" stroke-dasharray="4 4"/>
          <rect x="${mid - 20}" y="${ry + 70}" width="40" height="16" rx="${R}" fill="#c7d2de"/>`;
      }
    }
  }

  // ---- 本体の形 ----
  const back = 12;                                                 // 奥の辺は少し短く見える
  const body = roundedPoly([[fx - D, fy + back], [fx, fy], [fx + fw, fy], [fx + fw, bottom], [fx, bottom], [fx - D, bottom - back]], R);
  const sideFill = `M${fx} ${fy - 4}L${fx - D - 4} ${fy + back - 4}V${bottom - back + 4}L${fx} ${bottom + 4}Z`;
  const foot = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${R}" fill="${fill}" stroke="${O}" stroke-width="2.6"/>`;

  return `<svg class="machine" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(machine.name)}">
  <defs><clipPath id="${id}w"><rect x="${wx}" y="${wy}" width="${ww}" height="${wh}" rx="${R}"/></clipPath>
    <clipPath id="${id}b"><path d="${body}"/></clipPath>
    ${patternDefs(id, machine.pattern, B)}
    ${light ? `<filter id="${id}g" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="10"/></filter>` : ''}</defs>
  <ellipse cx="${fx + fw / 2 - D / 2}" cy="${bottom + 18}" rx="${fw / 2 + D}" ry="11" fill="#0e1633" opacity="${light === 'night' ? 0.4 : 0.16}"/>
  ${light === 'night' ? `<ellipse cx="${fx + fw / 2 - D / 2}" cy="${bottom + 14}" rx="${fw / 2 - 10}" ry="6" fill="#0e1633" opacity=".35"/>` : ''}
  ${foot(fx - D + 4, bottom - 18, 26, 26, '#2b3352')}
  ${foot(fx + fw - 40 - D, bottom - 18, 26, 26, '#2b3352')}
  ${foot(fx + 6, bottom - 6, 32, 22, '#3b4466')}
  ${foot(fx + fw - 40, bottom - 6, 32, 22, '#3b4466')}
  <path d="${body}" fill="#f6fbff"/>
  <g clip-path="url(#${id}b)">
    <path d="M${fx} ${lowY + 54}L${fx + fw} ${lowY - 6}V${bottom}H${fx}z" fill="${shade(B, 0.62)}"/>
    <path d="M${fx + fw} ${lowY + 34}V${bottom}H${fx + 150}z" fill="${shade(B, 0.25)}"/>
    <path d="${sideFill}" fill="${shade(B, -0.08)}"/>
    ${machine.pattern ? `<g clip-path="url(#${id}b)"><path d="M${fx} ${lowY + 54}L${fx + fw} ${lowY - 6}V${bottom}H${fx}z" fill="url(#${id}p)"/><path d="${sideFill}" fill="url(#${id}p)"/></g>` : ''}
    <path d="M${fx - D + 7} ${fy + back + 12}V${bottom - back - 12}" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".4"/>
  </g>
  <path d="M${fx} ${fy}V${bottom}" stroke="${O}" stroke-width="3" clip-path="url(#${id}b)"/>
  <path d="${body}" fill="none" stroke="${O}" ${sw}/>
  ${light ? `<path d="${body}" fill="${light === 'night' ? '#0f1a45' : '#5a2a3a'}" opacity="${light === 'night' ? 0.34 : 0.12}"/>
    <rect x="${wx - 10}" y="${wy - 10}" width="${ww + 20}" height="${wh + 20}" rx="${R + 6}" fill="#fff3c0" opacity="${light === 'night' ? 1 : 0.5}" filter="url(#${id}g)"/>
    <rect x="${fx + 12}" y="${fy + 12}" width="${fw - 24}" height="46" rx="${R}" fill="${B}" opacity="${light === 'night' ? 0.9 : 0.5}" filter="url(#${id}g)"/>` : ''}
  <rect x="${fx + 12}" y="${fy + 12}" width="${fw - 24}" height="46" rx="${R}" fill="${B}" stroke="${O}" ${sw}/>
  ${machine.pattern ? `<rect x="${fx + 13.5}" y="${fy + 13.5}" width="${fw - 27}" height="43" rx="${R - 1}" fill="url(#${id}p)"/>` : ''}
  <path d="M${fx + 120} ${fy + 13.5}h34l-26 43h-34zM${fx + 166} ${fy + 13.5}h12l-26 43h-12z" fill="#fff" opacity=".22"/>
  <g transform="translate(${fx + fw / 2} ${fy + 35})" stroke="${O}" stroke-width="2.2" stroke-linejoin="round">
    <path d="M-9 -8h18l-2.5 19h-13z" fill="#fff"/><path d="M-11 -12h22v4h-22z" fill="#fff"/><path d="M2 -12l3-6" fill="none" stroke-linecap="round"/>
    <path d="M-7.5 -1h15" stroke="${B}" stroke-width="3"/>
  </g>
  <rect x="${wx - 2}" y="${wy - 2}" width="${ww + 4}" height="${wh + 4}" rx="${R}" fill="${light === 'night' ? '#fbf6e2' : '#dfe9f4'}" stroke="${O}" ${sw}/>
  <g clip-path="url(#${id}w)">${cells}
    <path d="M${wx} ${wy}h70L${wx + 20} ${wy + wh}h-20z" fill="#fff" opacity=".35"/>
    <path d="M${wx + 84} ${wy}h18L${wx + 52} ${wy + wh}h-18z" fill="#fff" opacity=".28"/>
    ${light === 'night' ? `<rect x="${wx}" y="${wy}" width="${ww}" height="${wh}" fill="#fff4c8" opacity=".14"/><rect x="${wx}" y="${wy}" width="${ww}" height="5" fill="#fffbe8" opacity=".9"/>` : ''}
  </g>
  <rect x="${wx - 2}" y="${wy - 2}" width="${ww + 4}" height="${wh + 4}" rx="${R}" fill="none" stroke="${O}" ${sw}/>
  <rect x="${wx + ww + 10}" y="${wy + 14}" width="16" height="44" rx="${R}" fill="#3b4466" stroke="${O}" stroke-width="2.4"/>
  <rect x="${wx + ww + 15.5}" y="${wy + 22}" width="5" height="28" rx="${R}" fill="#1d2440"/>
  <rect x="${wx + ww + 10}" y="${wy + 72}" width="16" height="64" rx="${R}" fill="#3b4466" stroke="${O}" stroke-width="2.4"/>
  <circle cx="${wx + ww + 18}" cy="${wy + 88}" r="3.5" fill="#c7d2de"/><circle cx="${wx + ww + 18}" cy="${wy + 104}" r="3.5" fill="#c7d2de"/><circle cx="${wx + ww + 18}" cy="${wy + 120}" r="4" fill="#ffb92e"/>
  <rect x="${fx + fw - 104}" y="${lowY + 8}" width="46" height="44" rx="${R}" fill="#3b4466" stroke="${O}" ${sw}/>
  <rect x="${fx + fw - 96}" y="${lowY + 16}" width="30" height="10" rx="${R}" fill="#1d2440"/><rect x="${fx + fw - 96}" y="${lowY + 32}" width="30" height="10" rx="${R}" fill="#1d2440"/>
  <rect x="${fx + fw - 48}" y="${lowY + 8}" width="32" height="44" rx="${R}" fill="#3b4466" stroke="${O}" ${sw}/>
  <circle cx="${fx + fw - 32}" cy="${lowY + 26}" r="6.5" fill="#ffb92e" stroke="${O}" stroke-width="2"/>
  <rect x="${fx + 32}" y="${lowY + 64}" width="${fw - 64}" height="40" rx="${R}" fill="#4a5270" stroke="${O}" ${sw}/>
  <rect x="${fx + 40}" y="${lowY + 71}" width="${fw - 80}" height="12" rx="${R}" fill="#6b7393"/>
</svg>`;
}

// ---------- 街並み（設置場所 × 時間帯） ----------
export function timeOfDay(h = new Date().getHours()) {
  if (h >= 5 && h < 8) return 'dawn';
  if (h >= 8 && h < 16) return 'day';
  if (h >= 16 && h < 19) return 'evening';
  return 'night';
}

const SKY = {
  dawn: ['#9cc9f2', '#ffe0c8'], day: ['#7ccaff', '#dff3ff'],
  evening: ['#ffa77d', '#ffe3c4'], night: ['#1f2b5c', '#47599a'],
};

// 天気の重ね描き（雨・雪・台風・くもり）
function weatherOverlay(w) {
  if (w === 'rain' || w === 'typhoon') {
    const n = w === 'typhoon' ? 140 : 80;
    const lines = Array.from({ length: n }, (_, i) => { const x = (i * 97) % 920 - 10, y = (i * 53) % 540; return `<path d="M${x} ${y}l-${w === 'typhoon' ? 14 : 6} 22"/>`; }).join('');
    return `<rect width="900" height="560" fill="#5b6b86" opacity="${w === 'typhoon' ? 0.38 : 0.25}"/><g stroke="#e6f0ff" stroke-width="2" opacity=".7" stroke-linecap="round">${lines}</g>`;
  }
  if (w === 'snow') {
    return `<rect width="900" height="560" fill="#dfe7f2" opacity=".25"/><g fill="#fff">${Array.from({ length: 90 }, (_, i) => `<circle cx="${(i * 89) % 900}" cy="${(i * 61) % 540}" r="${2 + (i % 3)}"/>`).join('')}</g>`;
  }
  if (w === 'cloudy') return '<rect width="900" height="560" fill="#8a96ab" opacity=".14"/>';
  if (w === 'hot') return '<rect width="900" height="560" fill="#ffb347" opacity=".1"/>';
  return '';
}

const cloud = (x, y, k, op) => `<g transform="translate(${x} ${y}) scale(${k})" fill="#fff" opacity="${op}">
  <circle cx="0" cy="0" r="22"/><circle cx="26" cy="-10" r="28"/><circle cx="56" cy="0" r="22"/><rect x="0" y="0" width="56" height="22"/></g>`;

/** 背景の街並み。viewBox 900x560、地面は y=470。スマホでは中央（x 250〜650）あたりが見える */
const GROUND = {
  residential: { day: '#d9d3cb', night: '#3d4566', line: '#c9c2b8' },
  station:     { day: '#e3ddd2', night: '#434a6b', line: '#cfc7ba' },
  office:      { day: '#d6dbe2', night: '#3b4466', line: '#c3cad4' },
  park:        { day: '#e8dcc3', night: '#474a64', line: '#d6c7a8' },
  tourist:     { day: '#dcd4c6', night: '#43465f', line: '#c6bcab' },
  school:      { day: '#dedad3', night: '#40476a', line: '#cbc5bb' },
  waikiki:     { day: '#efdcb2', night: '#4a4a62', line: '#e0c994' },
  alamoana:    { day: '#e4e0d8', night: '#40476a', line: '#d2ccc0' },
  downtown:    { day: '#dadfe5', night: '#3b4466', line: '#c6ccd4' },
  diamondhead: { day: '#e2d3b6', night: '#47465c', line: '#cdbb97' },
  northshore:  { day: '#f0dfb6', night: '#4a4a62', line: '#e0c994' },
  airport:     { day: '#dfe3e8', night: '#3b4466', line: '#c8ced6' },
};
/** 地面の色（ページの下の余白も同じ色にする） */
export const groundColor = (loc, tod = timeOfDay()) => (GROUND[loc] || GROUND.residential)[tod === 'night' ? 'night' : 'day'];

function scenePalette(tod) {
  const night = tod === 'night';
  return night
    ? { night, far: '#2c3a6e', far2: '#34447a', b1: '#3b4c86', b2: '#33437b', b3: '#2a3768', glass: '#2d3c70', win: '#ffd76a', winOff: '#25305a',
        roof: '#232e58', roof2: '#4a3456', wall: '#46578f', tree1: '#2f6b55', tree2: '#24574a', trunk: '#3b3346', pole: '#2a3156', wire: '#1c2346',
        fence: '#6f7fb2', mount: '#2b3866', mount2: '#33427a' }
    : { night, far: '#cfe3f5', far2: '#bcd6ee', b1: '#eef6fd', b2: '#c6dff4', b3: '#a9cbe9', glass: '#9cc8ee', win: '#8ec3ec', winOff: '#8ec3ec',
        roof: '#6f86b3', roof2: '#e07a68', wall: '#fbf4e8', tree1: '#8fd36e', tree2: '#5fbb58', trunk: '#9a6b45', pole: '#8d8f99', wire: '#5b6070',
        fence: '#ffffff', mount: '#a8cfe8', mount2: '#8fbfe0' };
}

// ---------- 部品 ----------
const rnd = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
/** 窓のマス目。夜は一部だけ明かりがつく */
function windows(P, x, y, cols, rows, w, h, gx, gy, seed = 0, rx = 1.5) {
  let s = '';
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const on = !P.night || rnd(seed + i * 7 + j * 13) > 0.45;
    s += `<rect x="${x + j * (w + gx)}" y="${y + i * (h + gy)}" width="${w}" height="${h}" rx="${rx}" fill="${on ? P.win : P.winOff}"${!P.night && rnd(seed + i + j * 3) > 0.7 ? ' opacity=".75"' : ''}/>`;
  }
  return s;
}
/** 夜の光のにじみ */
const glow = (P, cx, cy, r, c = '#ffe9a8', op = 0.55) => (P.night ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}" opacity="${op}" filter="url(#__blur)"/>` : '');
/** 街灯（夜は灯りと地面の光） */
function lamp(P, x, top = 330, flip = false) {
  const d = flip ? -1 : 1;
  return `${P.night ? `<ellipse cx="${x + 22 * d}" cy="478" rx="70" ry="12" fill="#ffe6a0" opacity=".35" filter="url(#__blur)"/>
      <path d="M${x + 22 * d - 6} ${top + 10}L${x + 22 * d - 60} 476h120z" fill="#fff1c2" opacity=".12"/>` : ''}
    <rect x="${x - 2.5}" y="${top}" width="5" height="${470 - top}" fill="${P.pole}"/>
    <path d="M${x} ${top + 4}q${12 * d} -10 ${22 * d} 0" stroke="${P.pole}" stroke-width="4" fill="none" stroke-linecap="round"/>
    <rect x="${x + 22 * d - 9}" y="${top + 2}" width="18" height="8" rx="3" fill="${P.night ? '#fff4cc' : '#e9edf3'}" stroke="${P.pole}" stroke-width="2"/>
    ${glow(P, x + 22 * d, top + 8, 22, '#fff0b8', 0.8)}`;
}
/** 電柱 */
const pole = (P, x, top = 150) => `<rect x="${x - 4}" y="${top}" width="8" height="${470 - top}" fill="${P.pole}"/>
  <rect x="${x - 22}" y="${top + 16}" width="44" height="5" rx="2" fill="${P.pole}"/><rect x="${x - 16}" y="${top + 34}" width="32" height="4" rx="2" fill="${P.pole}"/>
  <rect x="${x + 4}" y="${top + 70}" width="12" height="16" rx="2" fill="${P.pole}"/>`;
/** 電柱の間の電線（たるみ付き） */
function wires(P, xs, top = 150) {
  let s = '';
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1], m = (a + b) / 2;
    for (const [dy, sag] of [[18, 26], [24, 30], [36, 22]]) s += `<path d="M${a} ${top + dy}Q${m} ${top + dy + sag} ${b} ${top + dy}" stroke="${P.wire}" stroke-width="1.6" fill="none" opacity=".8"/>`;
  }
  return s;
}
/** 木 */
const tree = (P, x, base, r, k = 0) => `<rect x="${x - r * 0.12}" y="${base - r * 1.2}" width="${r * 0.24}" height="${r * 1.2}" fill="${P.trunk}"/>
  <circle cx="${x}" cy="${base - r * 1.55}" r="${r}" fill="${P.tree2}"/><circle cx="${x - r * 0.45}" cy="${base - r * 1.25}" r="${r * 0.62}" fill="${P.tree2}"/>
  <circle cx="${x + r * 0.5}" cy="${base - r * 1.3}" r="${r * 0.58}" fill="${P.tree2}"/><circle cx="${x - r * 0.25}" cy="${base - r * 1.85}" r="${r * 0.5}" fill="${P.tree1}"/>
  ${k ? `<circle cx="${x + r * 0.35}" cy="${base - r * 1.65}" r="${r * 0.28}" fill="${P.tree1}"/>` : ''}`;
/** 切妻屋根の家 */
function house(P, x, w, h, roof, seed) {
  const y = 470 - h;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${P.night ? P.b1 : P.wall}"/>
    <path d="M${x - 10} ${y + 2}L${x + w / 2} ${y - w * 0.32}L${x + w + 10} ${y + 2}z" fill="${roof}"/>
    <path d="M${x - 10} ${y + 2}h${w + 20}" stroke="${P.night ? '#1b2346' : '#4c5a80'}" stroke-width="3" opacity=".35"/>
    ${windows(P, x + 14, y + 18, Math.max(1, Math.floor((w - 20) / 34)), Math.max(1, Math.floor((h - 40) / 40)), 22, 18, 12, 22, seed, 2)}
    <rect x="${x + w - 30}" y="${470 - 34}" width="18" height="34" rx="2" fill="${P.night ? '#2a3360' : '#b98f6a'}"/>`;
}
/** ビル（窓のマス目付き） */
function tower(P, x, top, w, c, seed, opts = {}) {
  const cols = Math.max(2, Math.floor((w - 16) / (opts.ww || 14 + 6)));
  const rows = Math.floor((470 - top - 20) / ((opts.wh || 10) + (opts.gy || 8)));
  return `<rect x="${x}" y="${top}" width="${w}" height="${470 - top}" fill="${c}"/>
    ${opts.cap ? `<rect x="${x - 4}" y="${top - 6}" width="${w + 8}" height="8" fill="${P.roof}"/>` : ''}
    ${opts.antenna ? `<rect x="${x + w / 2 - 1.5}" y="${top - 36}" width="3" height="36" fill="${P.pole}"/>${P.night ? `<circle cx="${x + w / 2}" cy="${top - 36}" r="3" fill="#ff6b6b"/>` : ''}` : ''}
    ${windows(P, x + 8, top + 12, cols, rows, opts.ww || 14, opts.wh || 10, 6, opts.gy || 8, seed)}`;
}
/** 遠くの低い街並み（シルエット） */
const farCity = (P, y0 = 360) => Array.from({ length: 16 }, (_, i) => {
  const w = 40 + rnd(i) * 50, h = 40 + rnd(i + 9) * 90, x = i * 58 - 10;
  return `<rect x="${x}" y="${y0 - h + 110}" width="${w}" height="${h}" fill="${i % 2 ? P.far : P.far2}"/>`;
}).join('');
/** 地面：歩道（タイル）と縁石 */
function ground(P, loc) {
  const g = GROUND[loc] || GROUND.residential;
  const base = P.night ? g.night : g.day, line = P.night ? '#000' : g.line;
  let s = `<rect y="468" width="900" height="92" fill="${base}"/>`;
  const beach = loc === 'waikiki' || loc === 'northshore';
  if (!beach) s += `<rect y="466" width="900" height="8" fill="${P.night ? '#555d80' : '#c4bcb0'}"/>`;          // 縁石
  if (beach) {                                           // 砂浜
    s += Array.from({ length: 70 }, (_, i) => `<circle cx="${(i * 53) % 900}" cy="${478 + (i * 17) % 78}" r="${1 + (i % 3) * 0.6}" fill="${line}" opacity="${P.night ? 0.15 : 0.7}"/>`).join('');
    s += `<path d="M0 520q120 -10 240 0t240 0t240 0t240 0" stroke="${line}" stroke-width="2" fill="none" opacity="${P.night ? 0.12 : 0.6}"/>`;
  } else if (loc === 'park') {
    s += `<path d="M0 500q450 -16 900 0V560H0z" fill="${P.night ? '#3f5a52' : '#a7d98b'}" opacity=".55"/>`;
    s += Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 47) % 900}" cy="${480 + (i * 13) % 70}" r="${1.5 + (i % 3)}" fill="${line}" opacity="${P.night ? 0.15 : 0.5}"/>`).join('');
  } else {
    const tile = loc === 'station' || loc === 'office' ? 45 : 60;
    s += Array.from({ length: Math.ceil(900 / tile) + 1 }, (_, i) => `<rect x="${i * tile}" y="474" width="1.5" height="86" fill="${line}" opacity="${P.night ? 0.12 : 0.9}"/>`).join('');
    s += [505, 535].map((y) => `<rect y="${y}" width="900" height="1.5" fill="${line}" opacity="${P.night ? 0.12 : 0.9}"/>`).join('');
    if (loc === 'station') s += `<rect y="478" width="900" height="10" fill="#f2c12e" opacity="${P.night ? 0.5 : 0.85}"/>${Array.from({ length: 60 }, (_, i) => `<circle cx="${i * 15 + 7}" cy="483" r="1.6" fill="#c99a12" opacity=".7"/>`).join('')}`;
    if (loc === 'tourist') s += Array.from({ length: 14 }, (_, i) => `<rect x="${i * 66 + 8}" y="476" width="58" height="26" rx="3" fill="${line}" opacity="${P.night ? 0.1 : 0.45}"/>`).join('');
  }
  if (!beach) s += `<circle cx="760" cy="520" r="14" fill="none" stroke="${line}" stroke-width="2.5" opacity="${P.night ? 0.2 : 0.9}"/>`;      // マンホール
  return s;
}

/** ヤシの木（横から）。lean：幹の傾き（右が正） */
function palmSide(P, x, base, h, lean = 0.15) {
  const tx = x + h * lean, ty = base - h;
  const trunk = P.night ? '#4a3f52' : '#a07548', leaf = P.night ? '#2c5e4c' : '#3fa55a', leaf2 = P.night ? '#24503f' : '#2f8f4a';
  const rings = Array.from({ length: 7 }, (_, i) => { const t = (i + 1) / 8; const cx = x + (tx - x) * t * t; const cy = base - h * t; return `<path d="M${cx - 6} ${cy}h12" stroke="${P.night ? '#3a3144' : '#80592f'}" stroke-width="2"/>`; }).join('');
  const frond = (ang, len, c) => { const a = (ang * Math.PI) / 180, ex = tx + Math.cos(a) * len, ey = ty + Math.sin(a) * len * 0.55 + len * 0.25;
    const mx = tx + Math.cos(a) * len * 0.5, my = ty + Math.sin(a) * len * 0.3 - 14;
    return `<path d="M${tx} ${ty}Q${mx} ${my} ${ex} ${ey}Q${mx} ${my + 16} ${tx} ${ty + 4}z" fill="${c}"/>`; };
  return `<path d="M${x - 7} ${base}Q${x + (tx - x) * 0.2} ${base - h * 0.6} ${tx - 4} ${ty}h8Q${x + (tx - x) * 0.2 + 8} ${base - h * 0.6} ${x + 7} ${base}z" fill="${trunk}"/>${rings}
    ${[[200, 70, leaf2], [-20, 70, leaf2], [160, 64, leaf], [20, 64, leaf], [235, 54, leaf], [-55, 54, leaf], [100, 40, leaf2]].map(([g, l, c]) => frond(g, l, c)).join('')}
    <circle cx="${tx - 4}" cy="${ty + 6}" r="5" fill="${P.night ? '#4a3f2a' : '#7a5a2a'}"/><circle cx="${tx + 5}" cy="${ty + 7}" r="5" fill="${P.night ? '#4a3f2a' : '#7a5a2a'}"/>`;
}
/** 海（水平線から手前まで） */
const ocean = (P, top, bottom = 470) => `<rect y="${top}" width="900" height="${bottom - top}" fill="${P.night ? '#1f3566' : '#3fb6e0'}"/>
  <rect y="${top}" width="900" height="6" fill="${P.night ? '#2a4378' : '#7fd3f0'}"/>
  ${Array.from({ length: 14 }, (_, i) => `<path d="M${(i * 137) % 900} ${top + 18 + (i * 23) % (bottom - top - 24)}h${30 + (i % 3) * 14}" stroke="#fff" stroke-width="2.5" stroke-linecap="round" opacity="${P.night ? 0.15 : 0.55}"/>`).join('')}
  ${P.night ? `<path d="M700 ${top + 4}L740 ${bottom}h40L720 ${top + 4}z" fill="#fff6d6" opacity=".18"/>` : ''}`;
const surfboard = (x, base, c, rot = 0) => `<g transform="rotate(${rot} ${x} ${base})"><ellipse cx="${x}" cy="${base - 46}" rx="12" ry="48" fill="${c}" stroke="${OUTLINE}" stroke-width="2.5"/><path d="M${x} ${base - 92}v90" stroke="#fff" stroke-width="3" opacity=".7"/></g>`;

// ---------- エリアごとの景色（地面より奥） ----------
function townLayer(loc, P) {
  switch (loc) {
    // ---------- ハワイ ----------
    case 'waikiki':
      return `<path d="M-20 330Q60 250 150 262Q220 230 280 300L320 330z" fill="${P.night ? '#2e3d63' : '#8fae8a'}"/>
        <path d="M30 330Q90 270 150 275Q205 255 250 312" stroke="${P.night ? '#26345a' : '#7a9a74'}" stroke-width="6" fill="none"/>
        ${ocean(P, 330)}
        ${tower(P, 620, 170, 110, P.night ? P.b2 : '#f4efe6', 3, { cap: true })}${tower(P, 740, 210, 130, P.night ? P.b1 : '#eaf2f8', 5, { cap: true })}
        <path d="M0 420Q450 400 900 420V470H0z" fill="${P.night ? '#4a4a62' : '#efdcb2'}"/>
        ${surfboard(560, 470, '#f2665a', -8)}${surfboard(590, 470, '#ffd04a', 6)}
        <path d="M340 470V392" stroke="${P.pole}" stroke-width="4"/><path d="M290 396Q340 360 390 396z" fill="#f2665a"/><path d="M315 396Q340 366 365 396" fill="#fff" opacity=".5"/>
        ${palmSide(P, 120, 470, 230, 0.25)}${palmSide(P, 220, 470, 170, -0.1)}${palmSide(P, 840, 470, 250, -0.22)}
        ${lamp(P, 700, 330, true)}`;
    case 'northshore':
      return `${ocean(P, 300)}
        ${[[60, 330], [330, 315], [620, 335]].map(([x, y]) => `<path d="M${x} ${y + 40}Q${x + 60} ${y - 30} ${x + 140} ${y + 10}Q${x + 110} ${y - 6} ${x + 96} ${y + 16}Q${x + 140} ${y + 30} ${x + 200} ${y + 40}z" fill="${P.night ? '#2a4378' : '#5cc6ea'}"/>
          <path d="M${x + 60} ${y + 8}Q${x + 100} ${y - 20} ${x + 140} ${y + 10}" stroke="#fff" stroke-width="5" fill="none" opacity="${P.night ? 0.3 : 0.9}" stroke-linecap="round"/>`).join('')}
        <path d="M0 410Q450 390 900 410V470H0z" fill="${P.night ? '#4a4a62' : '#f0dfb6'}"/>
        <rect x="560" y="378" width="170" height="70" rx="12" fill="${P.night ? '#c9c4d6' : '#ffffff'}"/><rect x="560" y="392" width="170" height="10" fill="#ffd04a"/>
        <rect x="586" y="410" width="60" height="26" rx="4" fill="${P.night ? '#ffe7a3' : '#bfe3f7'}"/>${glow(P, 616, 423, 40, '#ffe7a3', 0.4)}
        <circle cx="590" cy="452" r="14" fill="#2b3352"/><circle cx="700" cy="452" r="14" fill="#2b3352"/>
        ${surfboard(380, 460, '#5aa8f2', -6)}${surfboard(408, 460, '#f2665a', 4)}${surfboard(436, 460, '#3fb55a', 10)}
        ${palmSide(P, 90, 470, 240, 0.2)}${palmSide(P, 820, 470, 210, -0.18)}`;
    case 'alamoana':
      return `${farCity(P)}
        <rect x="150" y="250" width="600" height="220" rx="8" fill="${P.night ? P.b1 : '#f6e9dc'}"/>
        <rect x="140" y="240" width="620" height="16" rx="6" fill="${P.night ? P.roof : '#e3b48f'}"/>
        ${windows(P, 172, 276, 12, 2, 32, 30, 15, 18, 4, 3)}
        <rect x="380" y="380" width="140" height="90" fill="${P.night ? '#ffe7a3' : '#bfe3f7'}"/>${glow(P, 450, 420, 90, '#ffe7a3', 0.35)}
        ${['#f2665a', '#ffd04a', '#5aa8f2', '#3fb55a'].map((c, i) => `<rect x="${200 + i * 140}" y="262" width="22" height="70" rx="3" fill="${c}"/>`).join('')}
        ${palmSide(P, 110, 470, 220, 0.18)}${palmSide(P, 800, 470, 230, -0.2)}${palmSide(P, 560, 470, 150, 0.05)}
        ${lamp(P, 300, 320)}`;
    case 'downtown':
      return `${farCity(P, 330)}
        ${tower(P, -10, 110, 150, P.b3, 1, { cap: true })}${tower(P, 160, 60, 120, P.glass, 2, { antenna: true, ww: 10, wh: 12, gy: 6 })}
        ${tower(P, 600, 80, 140, P.glass, 4, { ww: 10, wh: 12, gy: 6 })}${tower(P, 760, 140, 150, P.b2, 6, { cap: true })}
        <rect x="320" y="170" width="70" height="300" fill="${P.night ? P.b1 : '#f3ead8'}"/><path d="M312 172h86l-43 -40z" fill="${P.night ? P.roof : '#c9b18a'}"/>
        <circle cx="355" cy="200" r="18" fill="#fff" stroke="${P.night ? P.roof : '#8a7350'}" stroke-width="4"/><path d="M355 200v-10M355 200l7 4" stroke="#555" stroke-width="2.5" stroke-linecap="round"/>
        ${glow(P, 355, 200, 30, '#fff3c4', 0.4)}${windows(P, 334, 240, 2, 7, 16, 18, 10, 14, 8, 2)}
        ${palmSide(P, 470, 470, 190, 0.1)}${palmSide(P, 250, 470, 160, -0.1)}
        ${lamp(P, 560, 320, true)}`;
    case 'diamondhead':
      return `<path d="M-30 470L60 300Q130 220 230 210Q330 150 450 190Q560 160 640 240Q760 260 820 330L930 470z" fill="${P.night ? '#3b3f5e' : '#b8946a'}"/>
        <path d="M60 300Q130 240 230 228Q330 172 450 206Q560 180 640 254" stroke="${P.night ? '#4a4e70' : '#d2b08a'}" stroke-width="10" fill="none" stroke-linecap="round"/>
        <path d="M120 360Q300 300 520 330T860 380V470H80z" fill="${P.night ? '#2f5049' : '#8fc77a'}"/>
        <path d="M200 470Q260 420 330 410T470 360" stroke="${P.night ? '#6a6680' : '#efe0bd'}" stroke-width="12" fill="none" stroke-linecap="round"/>
        ${tree(P, 90, 470, 40, 1)}${palmSide(P, 760, 470, 220, -0.15)}${palmSide(P, 840, 470, 170, -0.25)}
        <rect x="600" y="410" width="80" height="40" rx="4" fill="${P.night ? '#6c6a86' : '#8a5a3c'}"/><text x="640" y="436" text-anchor="middle" font-size="13" font-weight="900" fill="#fff" font-family="sans-serif">TRAIL</text>
        <rect x="636" y="450" width="8" height="20" fill="${P.night ? '#6c6a86' : '#8a5a3c'}"/>`;
    case 'airport':
      return `<g transform="translate(560 120) rotate(-12)"><path d="M0 0h140q20 0 20 10t-20 10H0z" fill="#fff" stroke="${OUTLINE}" stroke-width="2.5"/>
          <path d="M60 10l-30 46h22l40 -46zM60 10l-24 -36h18l34 36z" fill="#e9eef5" stroke="${OUTLINE}" stroke-width="2.5"/><path d="M0 10l-14 -22h14l14 22z" fill="#5aa8f2" stroke="${OUTLINE}" stroke-width="2.5"/>
          ${P.night ? '<circle cx="150" cy="10" r="4" fill="#ff6b6b"/>' : ''}</g>
        ${farCity(P, 380)}
        <rect x="660" y="150" width="40" height="230" fill="${P.night ? P.b2 : '#e9eef5'}"/><path d="M640 150h80l-10 -40h-60z" fill="${P.night ? '#ffe7a3' : '#9fd0ef'}" stroke="${P.pole}" stroke-width="3"/>
        <rect x="0" y="300" width="900" height="170" fill="${P.night ? P.b1 : '#f3f6fa'}"/><path d="M-10 300Q450 250 910 300z" fill="${P.night ? P.roof : '#cfd8e3'}"/>
        <rect x="0" y="330" width="900" height="100" fill="${P.night ? '#ffe7a3' : '#bfe3f7'}" opacity="${P.night ? 0.85 : 1}"/>
        ${Array.from({ length: 19 }, (_, i) => `<rect x="${i * 50}" y="330" width="4" height="100" fill="${P.night ? P.b2 : '#9fb3c8'}"/>`).join('')}${glow(P, 450, 380, 60, '#ffe7a3', 0.2)}
        ${palmSide(P, 120, 470, 200, 0.15)}${palmSide(P, 800, 470, 200, -0.15)}`;
    case 'station': {
      const train = Array.from({ length: 6 }, (_, i) => {
        const x = -40 + i * 168;
        return `<rect x="${x}" y="196" width="160" height="40" rx="8" fill="${P.night ? '#c9d3ea' : '#f4f7fb'}"/>
          <rect x="${x}" y="226" width="160" height="5" fill="#3d8ef5"/><rect x="${x}" y="231" width="160" height="3" fill="#2fae55"/>
          ${windows(P, x + 10, 204, 6, 1, 18, 13, 6, 0, i * 5, 2)}`;
      }).join('');
      return `${farCity(P)}
        ${tower(P, 40, 150, 150, P.b2, 3, { cap: true })}${tower(P, 700, 130, 170, P.b2, 7, { cap: true, antenna: true })}
        ${glow(P, 450, 215, 160, '#cfe1ff', 0.18)}
        ${train}
        <rect x="0" y="236" width="900" height="16" fill="${P.night ? '#4a5582' : '#9aa6bd'}"/><rect x="0" y="252" width="900" height="6" fill="${P.night ? '#3a4470' : '#7f8ba3'}"/>
        ${[60, 300, 540, 780].map((x) => `<rect x="${x}" y="258" width="22" height="212" fill="${P.night ? '#3d4776' : '#a9b4c8'}"/>`).join('')}
        ${[120, 360, 600, 840].map((x) => `<rect x="${x - 2}" y="150" width="4" height="86" fill="${P.pole}"/><rect x="${x - 18}" y="160" width="36" height="3" fill="${P.pole}"/>`).join('')}
        <path d="M0 166H900" stroke="${P.wire}" stroke-width="1.5" opacity=".7"/>
        <rect x="230" y="300" width="440" height="170" rx="6" fill="${P.b1}"/><rect x="210" y="290" width="480" height="16" rx="6" fill="${P.roof}"/>
        <rect x="390" y="304" width="120" height="34" rx="6" fill="${P.night ? '#fff4cc' : '#ffffff'}" stroke="${P.roof}" stroke-width="3"/>
        <text x="450" y="330" text-anchor="middle" font-size="20" font-weight="900" fill="${P.roof}" font-family="'Hiragino Sans','Noto Sans JP',sans-serif">駅</text>
        ${glow(P, 450, 321, 70, '#fff3c4', 0.5)}
        ${windows(P, 250, 352, 6, 3, 18, 18, 10, 12, 11, 2)}${windows(P, 520, 352, 6, 3, 18, 18, 10, 12, 21, 2)}
        <rect x="415" y="400" width="70" height="70" fill="${P.night ? '#ffe7a3' : '#cfe3f7'}"/>
        ${lamp(P, 215, 330)}${lamp(P, 685, 330, true)}`;
    }
    case 'office':
      return `${farCity(P, 330)}
        ${tower(P, -10, 90, 140, P.b3, 1, { cap: true })}
        ${tower(P, 150, 40, 120, P.glass, 2, { antenna: true, ww: 10, wh: 12, gy: 6 })}
        ${tower(P, 290, 120, 110, P.b2, 3, { cap: true })}
        ${tower(P, 420, 70, 130, P.glass, 4, { ww: 10, wh: 12, gy: 6 })}
        <path d="M420 70l130 0l-130 120z" fill="#fff" opacity="${P.night ? 0.05 : 0.25}"/>
        ${tower(P, 570, 20, 120, P.b3, 5, { antenna: true, cap: true })}
        ${tower(P, 710, 100, 120, P.glass, 6, { ww: 10, wh: 12, gy: 6 })}
        ${tower(P, 840, 150, 90, P.b2, 7, { cap: true })}
        <g stroke="${P.night ? '#c99a2e' : '#f2b233'}" stroke-width="4" fill="none"><path d="M770 100V0M770 6H880M770 6L700 30"/><path d="M760 100h20"/></g>
        ${P.night ? `<circle cx="770" cy="2" r="3" fill="#ff6b6b"/>` : ''}
        ${[260, 640].map((x) => `<rect x="${x - 26}" y="440" width="52" height="30" rx="4" fill="${P.night ? '#3a4470' : '#cfd6df'}"/>${tree(P, x, 440, 22)}`).join('')}
        ${lamp(P, 205, 320)}${lamp(P, 700, 320, true)}`;
    case 'park':
      return `<path d="M-20 380Q160 250 360 330T760 300T940 330V470H-20z" fill="${P.mount2}"/>
        <path d="M-20 420Q220 330 450 390T940 380V470H-20z" fill="${P.night ? '#2f5049' : '#b7e3a1'}"/>
        ${tree(P, 90, 470, 62, 1)}${tree(P, 230, 470, 48)}${tree(P, 520, 470, 70, 1)}${tree(P, 700, 470, 56)}${tree(P, 850, 470, 60, 1)}
        <g fill="none" stroke="${P.night ? '#8f9cc8' : '#f07b5a'}" stroke-width="6" stroke-linecap="round"><path d="M600 470V380M640 470V380M592 380h56"/></g>
        <path d="M612 380v40M628 380v40" stroke="${P.pole}" stroke-width="2"/><rect x="606" y="418" width="28" height="5" rx="2" fill="${P.night ? '#6c7bb0' : '#3d8ef5'}"/>
        <path d="M300 470v-20h70v20M296 450h78" stroke="${P.night ? '#7b6a8a' : '#a8764d'}" stroke-width="6" fill="none" stroke-linecap="round"/>
        <rect x="0" y="452" width="900" height="18" rx="8" fill="${P.night ? '#2e5a4b' : '#79c766'}"/>
        ${lamp(P, 260, 320)}${lamp(P, 650, 320, true)}`;
    case 'tourist': {
      const lanterns = Array.from({ length: 11 }, (_, i) => {
        const x = 40 + i * 82, y = 168 + Math.sin((i / 10) * Math.PI) * 34;
        return `${glow(P, x, y + 12, 22, '#ffb35c', 0.6)}<rect x="${x - 1}" y="${y - 6}" width="2" height="8" fill="${P.wire}"/>
          <ellipse cx="${x}" cy="${y + 12}" rx="11" ry="15" fill="${P.night ? '#ffb35c' : '#e8453c'}"/><rect x="${x - 8}" y="${y - 3}" width="16" height="4" rx="1" fill="#2b2b2b"/><rect x="${x - 8}" y="${y + 25}" width="16" height="4" rx="1" fill="#2b2b2b"/>`;
      }).join('');
      const tier = (cx, y, w) => `<path d="M${cx - w / 2 - 14} ${y + 4}Q${cx} ${y - 14} ${cx + w / 2 + 14} ${y + 4}L${cx + w / 2} ${y - 6}H${cx - w / 2}z" fill="${P.night ? '#232846' : '#43475f'}"/><rect x="${cx - w / 2 + 6}" y="${y + 4}" width="${w - 12}" height="22" fill="${P.night ? '#7a3a3a' : '#c9503f'}"/>`;
      return `<path d="M-20 330L140 150L280 280L420 120L600 290L760 170L940 300V470H-20z" fill="${P.mount}"/>
        <path d="M380 160L420 120L462 162Z" fill="#fff" opacity="${P.night ? 0.3 : 0.85}"/>
        ${tower(P, 0, 320, 120, P.b2, 2)}${tower(P, 790, 310, 120, P.b2, 4)}
        <rect x="688" y="70" width="4" height="40" fill="${P.pole}"/>${[110, 160, 210, 260, 310].map((y, i) => tier(690, y, 90 - i * 0 + (4 - i) * 6)).reverse().join('')}<rect x="650" y="336" width="80" height="134" fill="${P.night ? '#7a3a3a' : '#c9503f'}"/>
        <path d="M300 340h300l-40 -34H340z" fill="${P.night ? '#232846' : '#43475f'}"/><rect x="330" y="340" width="240" height="130" fill="${P.night ? '#6e3434' : '#d9614d'}"/>
        ${windows(P, 350, 360, 5, 2, 30, 24, 12, 14, 5, 2)}
        <g fill="${P.night ? '#c0392b' : '#e8453c'}"><rect x="160" y="300" width="14" height="170"/><rect x="250" y="300" width="14" height="170"/><rect x="138" y="288" width="148" height="12" rx="4"/><rect x="150" y="314" width="124" height="9"/></g>
        <path d="M0 160Q450 230 900 160" stroke="${P.wire}" stroke-width="1.5" fill="none"/>${lanterns}`;
    }
    case 'school':
      return `${farCity(P)}
        <rect x="150" y="270" width="600" height="200" rx="4" fill="${P.night ? P.b1 : '#fbf5ea'}"/>
        <rect x="140" y="262" width="620" height="12" rx="4" fill="${P.roof}"/>
        <rect x="405" y="190" width="90" height="84" fill="${P.night ? P.b1 : '#fbf5ea'}"/><rect x="398" y="182" width="104" height="10" rx="3" fill="${P.roof}"/>
        <circle cx="450" cy="230" r="24" fill="#fff" stroke="${P.roof}" stroke-width="4"/><path d="M450 230v-13M450 230l9 5" stroke="${P.roof}" stroke-width="3" stroke-linecap="round"/>
        ${glow(P, 450, 230, 40, '#fff3c4', 0.4)}
        ${windows(P, 170, 292, 9, 3, 20, 22, 10, 20, 3, 2)}${windows(P, 512, 292, 7, 3, 20, 22, 10, 20, 9, 2)}
        <rect x="760" y="320" width="150" height="150" fill="${P.night ? P.b2 : '#dfe8f2'}"/><path d="M750 322q85 -50 170 0z" fill="${P.roof2}"/>
        ${tree(P, 70, 470, 54, 1)}${tree(P, 850, 470, 40)}
        <g stroke="${P.night ? '#4f7d6b' : '#4caf7a'}" stroke-width="1.2" opacity=".75">${Array.from({ length: 46 }, (_, i) => `<path d="M${i * 20} 360V470"/>`).join('')}${Array.from({ length: 6 }, (_, i) => `<path d="M0 ${360 + i * 20}H900"/>`).join('')}</g>
        <path d="M0 360H900" stroke="${P.night ? '#4f7d6b' : '#2f9e64'}" stroke-width="4"/>
        ${[0, 180, 360, 540, 720, 900].map((x) => `<rect x="${x - 3}" y="356" width="6" height="114" fill="${P.night ? '#4f7d6b' : '#2f9e64'}"/>`).join('')}
        ${pole(P, 120, 130)}${pole(P, 780, 130)}${wires(P, [-120, 120, 780, 1020], 130)}`;
    default: // residential
      return `${farCity(P, 380)}
        ${house(P, 20, 150, 170, P.roof, 1)}
        ${house(P, 205, 130, 150, P.roof2, 2)}
        <rect x="380" y="250" width="200" height="220" fill="${P.night ? P.b2 : '#f1e6d6'}"/><rect x="372" y="242" width="216" height="10" rx="3" fill="${P.roof}"/>
        ${windows(P, 396, 266, 5, 5, 26, 20, 10, 18, 7, 2)}
        ${[0, 1, 2, 3].map((i) => `<rect x="390" y="${300 + i * 38}" width="180" height="3" fill="${P.night ? '#566399' : '#d4c4ad'}"/>`).join('')}
        ${house(P, 625, 140, 160, P.roof2, 4)}${house(P, 795, 120, 150, P.roof, 5)}
        ${tree(P, 360, 450, 22)}${tree(P, 600, 450, 20, 1)}
        <rect x="0" y="430" width="900" height="40" fill="${P.night ? '#4b5584' : '#d8d2c6'}"/>
        ${Array.from({ length: 23 }, (_, i) => `<path d="M${i * 40} 430v40M0 450H900" stroke="${P.night ? '#3d4675' : '#c2baac'}" stroke-width="1.5"/>`).join('')}
        <rect x="0" y="426" width="900" height="6" fill="${P.night ? '#566399' : '#c9c1b3'}"/>
        ${pole(P, 175, 130)}${pole(P, 720, 140)}${wires(P, [-140, 175, 720, 1040], 130)}
        ${lamp(P, 705, 320, true)}`;
  }
}

export function sceneSVG(locationId, tod = timeOfDay(), weather = 'sunny') {
  const id = nid();
  const P = scenePalette(tod);
  const [top, bottom] = SKY[tod];
  const stars = P.night ? Array.from({ length: 40 }, (_, i) => `<circle cx="${(i * 223) % 900}" cy="${(i * 71) % 220}" r="${i % 4 ? 1 : 1.8}" fill="#fff" opacity=".8"/>`).join('') : '';
  const orb = P.night ? `<circle cx="760" cy="80" r="26" fill="#fff6d6"/><circle cx="772" cy="72" r="23" fill="${top}"/>`
    : `<circle cx="760" cy="${tod === 'day' ? 80 : 190}" r="34" fill="${tod === 'day' ? '#fff5c2' : '#ffd29a'}"/>`;
  const tint = tod === 'evening' ? '<rect width="900" height="560" fill="#ff8a4c" opacity=".14"/>' : tod === 'dawn' ? '<rect width="900" height="560" fill="#ffc9a8" opacity=".1"/>' : '';
  const body = townLayer(locationId, P).replaceAll('url(#__blur)', `url(#${id}b)`);
  return `<svg class="scene-bg" viewBox="0 0 900 560" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset=".3" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient>
      <filter id="${id}b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter></defs>
    <rect width="900" height="560" fill="url(#${id})"/>${stars}${orb}
    ${P.night ? '' : cloud(120, 110, 1, 0.95) + cloud(520, 70, 0.8, 0.9) + cloud(640, 200, 0.6, 0.8)}
    ${ground(P, locationId).replaceAll('url(#__blur)', `url(#${id}b)`)}
    ${body}
    ${tint}
    ${weatherOverlay(weather)}
  </svg>`;
}
