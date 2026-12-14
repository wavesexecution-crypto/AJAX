// Hand-rolled SVG charts (no chart library, no build step).
// Colors follow the verified AMPL Capital palette (amplcapital.com):
// deep teal #006969, teal #028D82, gold #F3CC00, muted gold #C8A96A,
// then derived tints of those tokens.
export const PALETTE = ['#006969', '#028D82', '#F3CC00', '#C8A96A', '#3AA79C', '#CA3C08', '#9DB8B4', '#004B4B'];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// Horizontal bar chart from [{label, value}]
// Geometry: a reserved label column (never overlapping the plot), natural
// aspect height (no fixed-height letterboxing), full labels in <title>.
// Optional `height` distributes spare vertical space evenly BETWEEN rows
// (gap grows, bars keep their thickness) so sparse charts fill their panel
// deliberately instead of clustering at the top.
export function barChart(data, { barH = 26, gap = 14, maxLabel = 172, height = 0 } = {}) {
  if (!data.length || data.every((d) => !d.value)) {
    return `<div class="chart-empty">No data yet — values will appear here as records are added.</div>`;
  }
  const max = Math.max(...data.map((d) => d.value));
  const n = data.length;
  const effGap = height && n > 1 ? Math.max(gap, (height - 8 - barH * n) / (n - 1)) : gap;
  const rowH = barH + effGap;
  const totalH = height || (n * rowH + 8);
  const width = 600;
  const valueW = 40;
  const plotW = width - maxLabel - valueW;
  const rows = data.map((d, i) => {
    const y = i * rowH + 4;
    const w = max ? Math.max(2, (d.value / max) * plotW) : 0;
    const label = d.label.length > 24 ? d.label.slice(0, 23) + '…' : d.label;
    return `<text x="0" y="${y + barH - 8}" class="svg-label"><title>${esc(d.label)}</title>${esc(label)}</text>
      <rect x="${maxLabel}" y="${y}" width="${w.toFixed(1)}" height="${barH}" rx="5" fill="${PALETTE[i % PALETTE.length]}"><title>${esc(d.label)}: ${d.value}</title></rect>
      <text x="${maxLabel + w + 8}" y="${y + barH - 8}" class="svg-value">${d.value}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${width} ${totalH}" class="chart-svg" role="img" aria-label="Bar chart: ${data.map((d) => `${esc(d.label)} ${d.value}`).join(', ')}">${rows}</svg>`;
}

// Donut chart from [{label, value}]
export function donutChart(data) {
  const items = data.filter((d) => d.value > 0);
  const total = items.reduce((n, d) => n + d.value, 0);
  if (!total) return `<div class="chart-empty">No data yet — values will appear here as records are added.</div>`;
  const cx = 90, cy = 90, r = 74, inner = 48;
  let angle = -Math.PI / 2;
  const slices = items.map((d, i) => {
    const frac = d.value / total;
    const a1 = angle, a2 = angle + frac * Math.PI * 2;
    angle = a2;
    const large = frac > 0.5 ? 1 : 0;
    const p = (a, rad) => `${(cx + rad * Math.cos(a)).toFixed(1)},${(cy + rad * Math.sin(a)).toFixed(1)}`;
    return `<path d="M ${p(a1, r)} A ${r} ${r} 0 ${large} 1 ${p(a2, r)} L ${p(a2, inner)} A ${inner} ${inner} 0 ${large} 0 ${p(a1, inner)} Z" fill="${PALETTE[i % PALETTE.length]}" stroke="#fff" stroke-width="2"><title>${esc(d.label)}: ${d.value} (${Math.round(frac * 100)}%)</title></path>`;
  }).join('');
  const legend = items.map((d, i) => `
    <li><span class="legend-dot" style="background:${PALETTE[i % PALETTE.length]}"></span>${esc(d.label)}
    <span class="legend-val">${d.value} · ${Math.round((d.value / total) * 100)}%</span></li>`).join('');
  return `<div class="donut-wrap">
    <svg viewBox="0 0 180 180" class="chart-svg donut" role="img" aria-label="Donut chart">
      ${slices}
      <text x="90" y="87" class="svg-total">${total}</text>
      <text x="90" y="106" class="svg-sub">total</text>
    </svg>
    <ul class="legend">${legend}</ul>
  </div>`;
}

// Simple area/line sparkline from [{label, count}]
export function trendChart(data) {
  if (!data.length) return `<div class="chart-empty">No trend data yet.</div>`;
  const w = 560, h = 150, pad = 12;
  const max = Math.max(1, ...data.map((d) => d.count));
  const stepX = (w - pad * 2) / Math.max(1, data.length - 1);
  const pts = data.map((d, i) => [pad + i * stepX, h - pad - (d.count / max) * (h - pad * 2)]);
  const line = pts.map((p) => p.join(',')).join(' ');
  const dots = pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="#028D82"><title>${esc(data[i].label)}: ${data[i].count} enquiries</title></circle>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" class="chart-svg" role="img" aria-label="Enquiries per day, last 14 days" preserveAspectRatio="none">
    <polyline points="${line}" fill="none" stroke="#028D82" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}
  </svg>
  <div class="chart-axis"><span>${esc(data[0].label)}</span><span>${esc(data[data.length - 1].label)}</span></div>`;
}
