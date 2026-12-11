// ===== Laporan harian per Departemen: Excel (.xlsx, format "HASIL TEMUAN") & PDF =====
const TARGET = 3, RL = { RINGKAS: 'R1', RAPI: 'R2', RESIK: 'R3', RAWAT: 'R4', RAJIN: 'R5', K3: 'K3' };
const MON = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'], MONS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sept', 'Okt', 'Nov', 'Des'];
const dLong = d => { const [y, m, x] = d.split('-'); return `${x} ${MON[+m - 1]} ${y}` }, dShort = d => { const [y, m, x] = d.split('-'); return `${x} ${MONS[+m - 1]} ${y.slice(2)}` }, dSlash = d => d ? d.split('-').reverse().join('/') : '';
const periodLabel = period => /^\d{4}-\d{2}$/.test(period) ? ML(period) : dShort(period);
const SIGN0 = { n1: 'Aditya Saputra', j1: 'SPV SHE', n2: '...............', j2: 'SPV/ Leader Dept.' };
const SHORT = { 'Bus': 'BUS', 'Minibus': 'MINIBUS', 'Bus & Box HD': 'BUS BOX HD', 'Production Component': 'COMPONENT', 'Office': 'OFFICE', 'Gudang': 'GUDANG' };
const FIND_DEPT = { 'Bus': 'BUS', 'Minibus': 'MINI BUS', 'Bus & Box HD': 'BUS BOX HD', 'Production Component': 'COMPONENT', 'Office': 'OFFICE', 'Gudang': 'GUDANG' };
const MONTHLY_REPORT_DEPT_ORDER = ['Minibus', 'Bus', 'Bus & Box HD', 'Production Component', 'Office', 'Gudang'];
const MONTHLY_REPORT_DEPT_LABEL = { 'Bus & Box HD': 'Box&HD', 'Production Component': 'Component' };
const MONTHLY_REPORT_DEPT_COLOR = { 'Minibus': '5B9BD5', 'Bus': 'ED7D31', 'Bus & Box HD': 'A5A5A5', 'Production Component': 'FFC000', 'Office': '70AD47', 'Gudang': '7030A0' };
const MON_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const BCX = { Body: 'ED7D31', Putty: '548235', Painting: 'FFD966', Finishing: 'FF3399' }, PALX = ['5B9BD5', 'A5A5A5', '70AD47', '9E480E', '7030A0', '00B0F0', 'C00000', 'FFC000', '264478', '636363'];
const bcx = b => BCX[b] || PALX[BNAMES.indexOf(b) % PALX.length], rd2 = z => z == null ? null : Math.round(z * 100) / 100, cm = z => z == null ? '-' : z.toFixed(2).replace('.', ',');
function canExportReport() {
    return typeof canExportReports === 'function' && canExportReports(me());
}
function guardReportExport() {
    if (canExportReport()) return true;
    alert('Akses ditolak');
    return false;
}
// ---------- data satu periode untuk satu departemen
const datesFor = (p5, d) => [...new Set(p5.filter(x => AR(x.bag).d === d).map(x => x.date))].sort().reverse();
function periodData(p5, period, dept) {
    const isMonth = /^\d{4}-\d{2}$/.test(period);
    const L = p5.filter(x => (isMonth ? x.date.slice(0, 7) === period : x.date === period) && AR(x.bag).d === dept);
    const bags = getAreas().filter(a => a.d === dept && L.some(x => x.bag === a.id)).map(a => {
        const l = L.filter(x => x.bag === a.id);
        return { a, b: a.b, v: R5.map(r => rd2(mean(l.map(x => mean(x.sc[r] || [])).filter(q => q != null)))), tm: l.flatMap(x => x.tm) }
    });
    return { period, dept, bags }
}
function periodDepartments(p5, period, dept) {
    const departments = dept === '__ALL__'
        ? getDepts().filter(department => p5.some(record => AR(record.bag).d === department &&
            (period.length === 7 ? record.date.slice(0, 7) === period : record.date === period)))
        : [dept];
    return departments.map(department => periodData(p5, period, department)).filter(data => data.bags.length);
}
// ---------- foto -> bytes + ukuran (JPEG/PNG langsung; format lain dirasterisasi via canvas)
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
function jpgSize(b) { let i = 2; while (i + 9 < b.length) { if (b[i] !== 0xFF) return null; const m = b[i + 1]; if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] }; i += 2 + ((b[i + 2] << 8) | b[i + 3]) } return null }
const pngSize = b => ({ w: ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0, h: ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0 });
async function photoInfo(uri) {
    if (!uri) return null; const m = /^data:image\/(jpeg|jpg|png);base64,(.+)$/.exec(uri);
    if (m) { const by = b64(m[2]), png = m[1] === 'png', sz = png ? pngSize(by) : jpgSize(by); if (sz && sz.w && sz.h) return { bytes: by, ext: png ? 'png' : 'jpeg', ...sz } }
    if (typeof Image === 'undefined') return null;
    return new Promise(res => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.naturalWidth || 400; c.height = im.naturalHeight || 260; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); res({ bytes: b64(c.toDataURL('image/png').split(',')[1]), ext: 'png', w: c.width, h: c.height }) }; im.onerror = () => res(null); im.src = uri })
}
// ================= EXCEL =================
async function buildExcelDay(D, sg, uniqueSummaryName = false) {
    const n = D.bags.length, cO = 3 + n, cA = 4 + n, cl = XL.col, dept = D.dept.toUpperCase(),
        SN = uniqueSummaryName ? `GRAFIK ${SHORT[D.dept] || dept}`.slice(0, 31) : 'GRAFIK ALL AREA';
    const T4 = { l: 'thin', r: 'thin', t: 'thin', b: 'thin' }, C = { h: 'center', v: 'center' }, H = { font: { sz: 14, b: 1 }, al: C, bd: T4 }, V = { font: { sz: 12 }, al: C, bd: T4, fmt: '0.00' };
    const g = XL.Sheet(SN, { zoom: 55, grid: false, fit: 'page' }); g.colW(0, 2.6).colW(1, 13.1).colW(2, 11.8); for (let i = 0; i < n; i++)g.colW(3 + i, 18); g.colW(cO, 13.2).colW(cA, 13.3).colW(cA + 1, 2);
    g.rowH(0, 8.15).rowH(1, 20.25).rowH(2, 24).rowH(3, 18.75); for (let r = 4; r <= 10; r++)g.rowH(r, 18);
    const ttl = { font: { sz: 16, b: 1 }, al: C }; g.set(1, 1, `HASIL SAFETY PATROL 5RK3 ${dept}`, ttl); for (let c = 2; c <= cA; c++)g.style(1, c, ttl); g.merge(1, 1, 1, cA);
    g.set(2, cO, `Periode : ${periodLabel(D.period)}`, { font: { sz: 14, b: 1 }, al: C }); g.style(2, cA, { font: { sz: 14, b: 1 }, al: C }); g.merge(2, cO, 2, cA);
    g.style(3, 1, H).set(3, 2, 'TARGET', H); D.bags.forEach((b, j) => g.set(3, 3 + j, b.b.toUpperCase(), H)); g.set(3, cO, 'AVERAGE', H).style(3, cA, H).merge(3, cO, 3, cA);
    const L0 = cl(3), L1 = cl(2 + n), all = rd2(mean(D.bags.flatMap(b => b.v.filter(z => z != null))));
    R5.forEach((r, i) => {
        const row = 4 + i; g.set(row, 1, r, { font: { sz: 14, b: 1 }, al: { h: 'left', v: 'center' }, bd: T4 }).set(row, 2, TARGET, { font: { sz: 14 }, al: C, bd: T4 });
        D.bags.forEach((b, j) => g.set(row, 3 + j, b.v[i], V));
        g.set(row, cA, rd2(mean(D.bags.map(b => b.v[i]).filter(z => z != null))), V, `AVERAGE(${L0}${row + 1}:${L1}${row + 1})`);
        if (i === 0) g.set(row, cO, all, { font: { sz: 14, b: 1 }, al: C, bd: T4, fmt: '0.00' }, `AVERAGE(${L0}5:${L1}10)`); else g.style(row, cO, { font: { sz: 14, b: 1 }, al: C, bd: T4 })
    });
    g.merge(4, cO, 9, cO);
    g.set(10, 1, 'AVERAGE', H).style(10, 2, H); g.merge(10, 1, 10, 2); D.bags.forEach((b, j) => g.set(10, 3 + j, rd2(mean(b.v.filter(z => z != null))), V, `AVERAGE(${cl(3 + j)}5:${cl(3 + j)}10)`)); g.style(10, cO, H).style(10, cA, V);
    // grafik: 2 per baris
    let tot = 0; for (let c = 0; c <= cA + 1; c++)tot += g.colPx(c); const cw = Math.floor((tot - 30) / 2), ch = Math.round(cw * 0.58), y0 = g.topPx(12) + 8;
    D.bags.forEach((b, j) => g.chart({ sheet: SN, catCol: 'B', r1: 5, r2: 10, hr: 4, valCol: cl(3 + j), tgtCol: 'C', cats: R5, vals: b.v, tgt: R5.map(() => TARGET), name: b.b.toUpperCase(), color: bcx(b.b), t1: 'HASIL SAFETY PATROL 5RK3 ', t2: `${b.b.toUpperCase()} ${dept}` }, 10 + (j % 2) * (cw + 10), y0 + Math.floor(j / 2) * (ch + 10), cw, ch));
    const yEnd = y0 + Math.ceil(n / 2) * (ch + 10), sr = 12 + Math.ceil((yEnd - g.topPx(12)) / 21) + 2, sc = Math.max(3, cO - 1);
    g.set(sr, 1, 'Dibuat oleh,').set(sr, sc, 'Menyetujui,').rowH(sr + 1, 22);
    g.set(sr + 3, 1, sg.n1, { font: { b: 1, u: 1 } }).style(sr + 3, 2, { font: { b: 1, u: 1 } }).set(sr + 3, sc, sg.n2, { font: { u: 1 } }).set(sr + 4, 1, sg.j1).set(sr + 4, sc, sg.j2);
    const sheets = [g], used = new Set([SN]);
    // ---- sheet temuan per bagian
    for (const b of D.bags) {
        let nm = `FT ${SHORT[D.dept]} ${b.b.toUpperCase()}`.replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31), k = 2; while (used.has(nm)) nm = nm.slice(0, 28) + ' ' + (k++); used.add(nm);
        const N = Math.max(1, b.tm.length), R1 = 5, R2 = R1 + N - 1;
        const s = XL.Sheet(nm, { zoom: 40, fit: 'width', scale: 44, orientation: 'landscape', printArea: `$B$2:$M$${R2 + 1}` });
        [[0, 9], [1, 9.25], [2, 14.25], [3, 7.25], [4, 50.25], [5, 62.75], [6, 46.0833333333], [7, 39.3333333333], [8, 12.0833333333], [9, 22.0833333333], [10, 24.3333333333], [11, 47.3333333333], [12, 10.25]].forEach(([c, w]) => s.colW(c, w));
        s.colW(7, 0).rowH(0, 16.5).rowH(3, 30).rowH(4, 29.15);
        const tt = `HASIL TEMUAN PATROL 5RK3 ${b.b.toUpperCase()} ${dept}`, tb = (r, c) => ({ l: c === 1 ? 'medium' : null, r: c === 12 ? 'medium' : null, t: r === 1 ? 'medium' : null, b: r === 3 ? 'thin' : null });
        for (let r = 1; r <= 3; r++)for (let c = 1; c <= 12; c++)s.style(r, c, { font: { sz: r === 1 && c === 1 ? 26 : 12, b: r === 1 && c === 1 }, al: C, bd: tb(r, c) });
        s.set(1, 1, tt, { font: { sz: 26, b: 1 }, al: C, bd: tb(1, 1) }).merge(1, 1, 3, 12);
        const hd = ['DEPT', 'BAG', 'No', 'Temuan', 'Keterangan', 'Perbaikan', 'POTENSI BAHAYA STOP 7', '5R', 'PIC', 'Due Date', 'Update', 'Status'];
        hd.forEach((h, i) => s.set(4, 1 + i, h, { font: { sz: 16, b: 1 }, al: C, fill: h === '5R' ? '00FF00' : null, bd: { l: i === 0 ? 'medium' : 'thin', r: i === 11 ? 'medium' : 'thin', t: 'medium', b: 'thin' } }));
        const bd = (r, c) => ({ l: c === 1 ? 'medium' : 'thin', r: c === 12 ? 'medium' : 'thin', t: 'thin', b: r === R2 ? 'medium' : 'thin' });
        const fit = (p, W) => p ? (sc => ({ w: Math.round(p.w * sc), h: Math.round(p.h * sc) }))(Math.min((W - 16) / p.w, 430 / p.h, 1.5)) : null,
            photoLayout = (photos, W) => {
                let y = 0;
                const items = [];
                for (const p of photos) {
                    const d = fit(p, W);
                    if (d) { items.push({ p, d, y }); y += d.h + 8 }
                }
                return { items, height: Math.max(0, y - 8) };
            },
            WE = XL.px(50.25), WK = XL.px(47.3333333333), inf = [];
        for (const t of b.tm) inf.push({ f: await Promise.all(tmPhotos(t).map(photoInfo)), u: await Promise.all(tmUpdatePhotos(t).map(photoInfo)) });
        for (let i = 0; i < N; i++) {
            const r = R1 + i, t = b.tm[i], P = inf[i] || {}, df = photoLayout(P.f || [], WE), du = photoLayout(P.u || [], WK);
            s.rowH(r, t ? Math.max(232, Math.round((Math.max(df.height, du.height) + 16) * .75)) : 232);
            const F = (sz, o = {}) => ({ font: { sz }, bd: bd(r, 0), ...o });
            for (let c = 1; c <= 12; c++)s.style(r, c, { font: { sz: 16 }, al: C, bd: bd(r, c) });
            if (i === 0) { s.set(r, 1, FIND_DEPT[D.dept] || D.dept.toUpperCase(), { font: { sz: 20 }, al: { h: 'center', v: 'center', rot: 255 }, bd: bd(r, 1) }).set(r, 2, b.b.toUpperCase(), { font: { sz: 24 }, al: { h: 'center', v: 'center', rot: 255 }, bd: bd(r, 2) }) }
            if (!t) { s.set(r, 3, '-', { font: { sz: 24 }, al: C, bd: bd(r, 3) }).set(r, 5, 'Tidak ada temuan', { font: { sz: 24 }, al: { v: 'center', wrap: 1 }, bd: bd(r, 5) }); continue }
            s.set(r, 3, i + 1, { font: { sz: 24 }, al: C, bd: bd(r, 3) }).set(r, 5, t.ket || '', { font: { sz: 24 }, al: { v: 'center', wrap: 1 }, bd: bd(r, 5) }).set(r, 6, t.perb || '', { font: { sz: 16 }, al: { v: 'center', wrap: 1 }, bd: bd(r, 6) })
                .set(r, 8, RL[t.r] || t.r, { font: { sz: 24 }, al: { h: 'center', v: 'center', wrap: 1 }, bd: bd(r, 8) }).set(r, 9, t.pic || '', { font: { sz: 16 }, al: { h: 'center', v: 'center', wrap: 1 }, bd: bd(r, 9) }).set(r, 10, dSlash(t.due), { font: { sz: 16 }, al: C, bd: bd(r, 10) })
                .set(r, 12, String(t.status).toUpperCase(), { font: { sz: 16 }, al: C, bd: bd(r, 12) });
            const ph = (layout, col, W) => layout.items.forEach(({ p, d, y }) => {
                const top = s.topPx(r) + Math.max(0, Math.round((s.rowPx(r) - layout.height) / 2)) + y;
                s.image(p.bytes, p.ext, s.leftPx(col) + Math.round((W - d.w) / 2), top, d.w, d.h);
            });
            ph(df, 4, WE); ph(du, 11, WK)
        }
        if (N > 1) { s.merge(R1, 1, R2, 1).merge(R1, 2, R2, 2) }
        sheets.push(s)
    }
    return { sheets }
}
async function exportExcelDay(p5, period, dept, sg) {
    if (!guardReportExport()) return;
    const reports = periodDepartments(p5, period, dept);
    if (!reports.length) return alert(`Tidak ada inspeksi ${dept === '__ALL__' ? 'untuk semua departemen' : dept} pada ${periodLabel(period)}.`);
    const sheets = [];
    for (const report of reports) sheets.push(...(await buildExcelDay(report, sg, dept === '__ALL__')).sheets);
    XL.download(`HASIL TEMUAN ${periodLabel(period)} (${dept === '__ALL__' ? 'Semua Departemen' : dept}).xlsx`, { sheets })
}
// ================= PDF =================
function svgChart(t1, t2, cats, vals, color, name) {
    const W = 470, l = 82, r = 14, top = 50, ph = 100, y0 = top + ph, pw = W - l - r, gw = pw / cats.length, bw = Math.min(34, gw * .5), H = y0 + 88, mx = Math.max(4, Math.ceil(Math.max(...vals.filter(z => z != null), TARGET) + .6)), Y = v => y0 - v / mx * ph, col = '#' + color;
    let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" width="430" height="${Math.round(430 * H / W)}" style="border:1px solid #d9d9d9;background:#fff"><text x="${W / 2}" y="20" font-size="13" font-weight="700" fill="#595959" text-anchor="middle">${esc(t1)}</text><text x="${W / 2}" y="38" font-size="13" font-weight="700" fill="#595959" text-anchor="middle">${esc(t2)}</text>`;
    for (let k = 0; k <= mx; k++)s += `<line x1="${l}" x2="${W - r}" y1="${Y(k)}" y2="${Y(k)}" stroke="#e3e3e3"/><text x="${l - 6}" y="${Y(k) + 3}" font-size="9" fill="#595959" text-anchor="end">${cm(k)}</text>`;
    const cx = i => l + gw * i + gw / 2;
    cats.forEach((c, i) => {
        const v = vals[i]; if (v != null) s += `<rect x="${cx(i) - bw / 2}" y="${Y(v)}" width="${bw}" height="${y0 - Y(v)}" fill="${col}"/><text x="${cx(i)}" y="${Y(v) - 4}" font-size="9" fill="#404040" text-anchor="middle">${cm(v)}</text>`;
        s += `<text x="${cx(i)}" y="${y0 + 13}" font-size="9" fill="#595959" text-anchor="middle">${c}</text><text x="${cx(i)}" y="${y0 + 31}" font-size="9" fill="#404040" text-anchor="middle">${cm(v)}</text><text x="${cx(i)}" y="${y0 + 49}" font-size="9" fill="#404040" text-anchor="middle">${TARGET}</text>`
    });
    s += `<polyline fill="none" stroke="#4472C4" stroke-width="2" points="${cats.map((c, i) => cx(i) + ',' + Y(TARGET)).join(' ')}"/>` + cats.map((c, i) => `<text x="${cx(i) + bw / 2 + 3}" y="${Y(TARGET) + 3}" font-size="9" fill="#404040">${TARGET}</text>`).join('');
    s += [18, 36, 54].map(d => `<line x1="${l - 76}" x2="${W - r}" y1="${y0 + d}" y2="${y0 + d}" stroke="#d0d0d0"/>`).join('') + `<line x1="${l - 76}" x2="${l - 76}" y1="${y0 + 18}" y2="${y0 + 54}" stroke="#d0d0d0"/><line x1="${W - r}" x2="${W - r}" y1="${y0 + 18}" y2="${y0 + 54}" stroke="#d0d0d0"/>` + Array.from({ length: cats.length + 1 }, (_, i) => `<line x1="${i ? l + gw * i : l}" x2="${i ? l + gw * i : l}" y1="${y0 + 18}" y2="${y0 + 54}" stroke="#d0d0d0"/>`).join('');
    s += `<rect x="${l - 72}" y="${y0 + 25}" width="8" height="8" fill="${col}"/><text x="${l - 61}" y="${y0 + 32}" font-size="9" fill="#404040">${esc(name)}</text><line x1="${l - 72}" x2="${l - 64}" y1="${y0 + 47}" y2="${y0 + 47}" stroke="#4472C4" stroke-width="2"/><text x="${l - 61}" y="${y0 + 50}" font-size="9" fill="#404040">TARGET</text>`;
    s += `<rect x="${W / 2 - 62}" y="${H - 16}" width="8" height="8" fill="${col}"/><text x="${W / 2 - 51}" y="${H - 9}" font-size="9" fill="#595959">${esc(name)}</text><line x1="${W / 2 + 8}" x2="${W / 2 + 20}" y1="${H - 12}" y2="${H - 12}" stroke="#4472C4" stroke-width="2"/><text x="${W / 2 + 25}" y="${H - 9}" font-size="9" fill="#595959">TARGET</text></svg>`; return s
}
function pdfHtml(D, sg) {
    const n = D.bags.length, dept = D.dept.toUpperCase(), all = mean(D.bags.flatMap(b => b.v.filter(z => z != null)));
    let h = `<div class="pr"><h1 class="c">HASIL SAFETY PATROL 5RK3 ${esc(dept)}</h1><div class="rt">Periode : ${periodLabel(D.period)}</div>
 <table class="gt"><tr><th></th><th>TARGET</th>${D.bags.map(b => `<th>${esc(b.b.toUpperCase())}</th>`).join('')}<th colspan="2">AVERAGE</th></tr>${R5.map((r, i) => `<tr><td class="l"><b>${r}</b></td><td>${TARGET}</td>${D.bags.map(b => `<td>${cm(b.v[i])}</td>`).join('')}${i === 0 ? `<td rowspan="6" class="ov">${cm(all)}</td>` : ''}<td>${cm(mean(D.bags.map(b => b.v[i]).filter(z => z != null)))}</td></tr>`).join('')}<tr><td colspan="2"><b>AVERAGE</b></td>${D.bags.map(b => `<td>${cm(mean(b.v.filter(z => z != null)))}</td>`).join('')}<td></td><td></td></tr></table>
 <div class="chs">${D.bags.map(b => svgChart('HASIL SAFETY PATROL 5RK3 ', `${b.b.toUpperCase()} ${dept}`, R5, b.v, bcx(b.b), b.b.toUpperCase())).join('')}</div>
 <div class="sig"><div><div>Dibuat oleh,</div><div class="sp"></div><div class="nm"><b><u>${esc(sg.n1)}</u></b></div><div>${esc(sg.j1)}</div></div><div><div>Menyetujui,</div><div class="sp"></div><div class="nm"><u>${esc(sg.n2)}</u></div><div>${esc(sg.j2)}</div></div></div></div>`;
    for (const b of D.bags) {
        const N = Math.max(1, b.tm.length);
        h += `<div class="pr pb"><table class="ft"><tr><th colspan="11" class="tt">HASIL TEMUAN PATROL 5RK3 ${esc(b.b.toUpperCase())} ${esc(dept)}</th></tr><tr><th>DEPT</th><th>BAG</th><th>No</th><th>Temuan</th><th>Keterangan</th><th>Perbaikan</th><th class="g5">5R</th><th>PIC</th><th>Due Date</th><th>Update</th><th>Status</th></tr>` +
            (b.tm.length ? b.tm.map((t, i) => `<tr>${i === 0 ? `<td rowspan="${N}" class="vt">${esc(FIND_DEPT[D.dept] || D.dept.toUpperCase())}</td><td rowspan="${N}" class="vt">${esc(b.b.toUpperCase())}</td>` : ''}<td class="c">${i + 1}</td><td class="ph">${tmPhotos(t).map(src => `<img style="display:block;max-width:100%;max-height:230px;margin:2px auto" src="${src}">`).join('')}</td><td>${esc(t.ket || '')}</td><td>${esc(t.perb || '')}</td><td class="c"><b>${RL[t.r] || t.r}</b></td><td>${esc(t.pic || '')}</td><td class="c">${dSlash(t.due)}</td><td class="ph">${tmUpdatePhotos(t).map(src => `<img style="display:block;max-width:100%;max-height:230px;margin:2px auto" src="${src}">`).join('')}</td><td>${String(t.status).toUpperCase()}</td></tr>`).join('') : `<tr><td class="vt">${esc(FIND_DEPT[D.dept] || D.dept.toUpperCase())}</td><td class="vt">${esc(b.b.toUpperCase())}</td><td class="c">-</td><td colspan="8">Tidak ada temuan</td></tr>`) + `</table></div>`
    }
    return h
}
function exportPdfDay(p5, period, dept, sg) {
    if (!guardReportExport()) return;
    const reports = periodDepartments(p5, period, dept);
    if (!reports.length) return alert(`Tidak ada inspeksi ${dept === '__ALL__' ? 'untuk semua departemen' : dept} pada ${periodLabel(period)}.`);
    if (!document.getElementById('prStyle2')) document.head.insertAdjacentHTML('beforeend', `<style id="prStyle2">#printArea{display:none}@page{size:A4 landscape;margin:7mm}@media print{body>*:not(#printArea){display:none!important}#printArea{display:block!important}#printArea *{-webkit-print-color-adjust:exact;print-color-adjust:exact}.pb{page-break-before:always}}
 .pr{font-family:"Times New Roman",serif;color:#000;font-size:11px}.pr h1{font-size:19px;margin:0 0 4px}.pr .c{text-align:center}.pr .rt{text-align:right;font-weight:700;font-size:13px;margin-bottom:4px}
 .pr table{border-collapse:collapse;width:100%}.pr .gt{margin-bottom:8px}.pr .gt th,.pr .gt td{border:1px solid #000;padding:2px 8px;text-align:center;font-size:12px}.pr .gt td.l{text-align:left}.pr .gt .ov{font-size:15px;font-weight:700}
 .pr .chs{text-align:center;font-size:0}.pr .chs svg{display:inline-block;margin:0 4px 6px;vertical-align:top;break-inside:avoid}.pr .sig{display:flex;justify-content:space-between;margin:10px 90px 0 30px;font-size:12px;break-inside:avoid}.pr .sig .sp{height:34px}
 .pr .ft{table-layout:fixed}.pr .ft th,.pr .ft td{border:1px solid #000;padding:5px 6px;font-size:11px;vertical-align:middle;overflow-wrap:anywhere}.pr .ft .tt{font-size:20px;text-align:center;padding:10px;border-width:2px 2px 1px}.pr .ft th{text-align:center;font-size:11px}.pr .ft .g5{background:#0f0}
 .pr .ft .c{text-align:center;font-size:16px}.pr .ft .vt{writing-mode:vertical-rl;text-orientation:upright;text-align:center;font-size:15px;letter-spacing:1px;width:34px}.pr .ft .ph{text-align:center;padding:4px}.pr .ft .ph img{max-width:100%;max-height:230px;object-fit:contain}.pr .ft tr{break-inside:avoid}</style>`);
    let pa = document.getElementById('printArea'); if (!pa) { document.body.insertAdjacentHTML('beforeend', '<div id="printArea"></div>'); pa = document.getElementById('printArea') }
    pa.innerHTML = reports.map(report => pdfHtml(report, sg)).join('');
    document.title = `HASIL TEMUAN ${periodLabel(period)} (${dept === '__ALL__' ? 'Semua Departemen' : dept})`;
    window.addEventListener('afterprint', () => { pa.innerHTML = '' }, { once: true });
    setTimeout(() => window.print(), 250)
}

// ================= EKSPOR HASIL INSPEKSI (DASHBOARD) =================
let IEXP = null;
function inspectionRecords(p5, scope, month) {
    return p5.filter(x => x.date.slice(0, 7) === month && (scope === '__ALL__' || AR(x.bag).d === scope));
}
function inspectionRows(records) {
    return records.map(record => {
        const area = AR(record.bag);
        const values = R5.map(r => rAvg(record, r));
        return { dept: area.d, area: area.b, date: record.date, values, average: mean(values.filter(v => v != null)) };
    }).sort((a, b) => (a.dept || '').localeCompare(b.dept || '') || (a.area || '').localeCompare(b.area || ''));
}
function inspectionGraphicData(records, scope, month) {
    const allDepartments = scope === '__ALL__';
    const items = allDepartments
        ? [...new Set(records.map(record => AR(record.bag).d).filter(Boolean))].sort().map(dept => {
            const deptRecords = records.filter(record => AR(record.bag).d === dept);
            return {
                b: dept,
                v: R5.map(r => rd2(mean(deptRecords.map(record => rAvg(record, r)).filter(v => v != null))))
            };
        })
        : [...new Set(records.map(record => record.bag))].map(areaId => {
            const area = AR(areaId);
            const areaRecords = records.filter(record => record.bag === areaId);
            return {
                b: area.b,
                v: R5.map(r => rd2(mean(areaRecords.map(record => rAvg(record, r)).filter(v => v != null))))
            };
        }).sort((a, b) => a.b.localeCompare(b.b, 'id'));
    return { month, dept: allDepartments ? 'ALL DEPARTEMEN' : scope, bags: items };
}
function openInspectionExport(kind, p5) {
    if (!guardReportExport()) return;
    let dg = document.getElementById('inspExpDlg');
    if (!dg) { document.body.insertAdjacentHTML('beforeend', '<dialog id="inspExpDlg" style="width:min(520px,94vw)"></dialog>'); dg = document.getElementById('inspExpDlg') }
    const months = [...new Set(p5.map(x => x.date.slice(0, 7)))].sort().reverse();
    IEXP = { kind, p5, month: months[0] || today().slice(0, 7) };
    dg.innerHTML = `<h3 style="margin:0 0 4px">${kind === 'excel' ? '⬇ Export Excel' : '🖨 Export PDF'} — Hasil Inspeksi</h3>
    <p style="margin:0 0 10px;color:var(--mut);font-size:12.5px">Laporan hasil nilai patroli per bulan untuk semua departemen.</p>
    <div><label>Bulan inspeksi</label><select id="inspMonth" onchange="IEXP.month=this.value;inspExportInfo()">${months.length ? months.map(m => `<option value="${m}" ${m === IEXP.month ? 'selected' : ''}>${ML(m)}</option>`).join('') : `<option value="${IEXP.month}">${ML(IEXP.month)}</option>`}</select></div>
    <div id="inspExportInfo" style="margin:10px 0 0;font-size:12.5px"></div>
    <div style="margin-top:18px;display:flex;gap:8px;justify-content:flex-end"><button class="btn g" onclick="document.getElementById('inspExpDlg').close()">Batal</button><button class="btn" id="inspGo" onclick="exportInspectionNow()">Export ${kind === 'excel' ? 'Excel' : 'PDF'}</button></div>`;
    dg.showModal();
    inspExportInfo();
}
function inspExportInfo() {
    const rows = inspectionRows(inspectionRecords(IEXP.p5, '__ALL__', IEXP.month));
    document.getElementById('inspExportInfo').innerHTML = rows.length
        ? `<span style="color:#0c7a55">✔ ${rows.length} hasil inspeksi bagian tersedia.</span>`
        : '<span style="color:var(--bad)">⚠ Tidak ada hasil inspeksi untuk pilihan ini.</span>';
}
function monthlyReportPeriod(month) {
    const [year, monthNumber] = month.split('-');
    return `${MON_EN[Number(monthNumber) - 1]} ${year}`;
}
function monthlyInspectionData(records) {
    const departments = [...new Set(records.map(record => AR(record.bag).d).filter(Boolean))].sort((a, b) => {
        const ai = MONTHLY_REPORT_DEPT_ORDER.indexOf(a), bi = MONTHLY_REPORT_DEPT_ORDER.indexOf(b);
        return (ai < 0 ? MONTHLY_REPORT_DEPT_ORDER.length : ai) - (bi < 0 ? MONTHLY_REPORT_DEPT_ORDER.length : bi) || a.localeCompare(b);
    });
    const scores = departments.map(department => {
        const deptRecords = records.filter(record => AR(record.bag).d === department);
        return R5.map(criterion => rd2(mean(deptRecords.map(record => rAvg(record, criterion)).filter(value => value != null))));
    });
    const findings = departments.map(department => {
        const items = records.filter(record => AR(record.bag).d === department).flatMap(record => record.tm || []);
        const completed = items.filter(item => ['selesai', 'terverifikasi'].includes(item.status)).length;
        return { department, total: items.length, completed, rate: items.length ? completed / items.length : 0 };
    });
    return {
        departments,
        scores,
        criterionAverages: R5.map((_, index) => rd2(mean(scores.map(values => values[index]).filter(value => value != null)))),
        departmentAverages: scores.map(values => rd2(mean(values.filter(value => value != null)))),
        findings
    };
}
function exportInspectionExcel(records, month) {
    if (!guardReportExport()) return;
    const D = monthlyInspectionData(records), period = monthlyReportPeriod(month), deptCount = D.departments.length,
        averageCol = 3 + deptCount, lastCol = averageCol, sheetName = period, col = XL.col;
    const border = { l: 'thin', r: 'thin', t: 'thin', b: 'thin' }, center = { h: 'center', v: 'center' },
        tableHead = { font: { sz: 14, b: 1 }, al: center, bd: border },
        numberCell = { font: { sz: 14 }, al: center, bd: border, fmt: '0.00' },
        averageCell = { font: { sz: 14, b: 1 }, al: center, bd: border, fmt: '0.00' },
        overallAverageCell = { ...averageCell, fill: 'FFFF00' },
        s = XL.Sheet(sheetName, {
            zoom: 80, grid: false, fit: 'page', orientation: 'landscape', paperSize: 9,
            printArea: `$A$2:$${col(lastCol)}$37`
        });
    const mergeWithBorder = (r1, c1, r2, c2) => {
        const baseStyle = s.cells[`${r1},${c1}`].s;
        for (let row = r1; row <= r2; row++) {
            for (let column = c1; column <= c2; column++) {
                const edge = {};
                if (row === r1) edge.t = border.t;
                if (row === r2) edge.b = border.b;
                if (column === c1) edge.l = border.l;
                if (column === c2) edge.r = border.r;
                s.style(row, column, { ...baseStyle, bd: edge });
            }
        }
        s.merge(r1, c1, r2, c2);
    };
    s.colW(0, 4.375).colW(1, 10.75).colW(2, 7.625);
    D.departments.forEach((_, index) => s.colW(3 + index, 13.625));
    s.colW(averageCol, 8);
    for (let c = averageCol + 1; c <= 16; c++) s.colW(c, 8);
    s.colW(17, 13.8).colW(18, 12).colW(19, 16.5).colW(20, 7.5);
    for (let row = 6; row <= 14; row++) s.rowH(row, 19.5);
    for (let row = 17; row < 17 + D.findings.length; row++) s.rowH(row, 27.75);

    const titleStyle = { font: { sz: 18, b: 1 }, al: center };
    s.set(1, 0, 'Monthly Report Patrol 5R&K3', titleStyle).merge(1, 0, 2, lastCol);
    s.set(3, 0, 'Area').set(3, 2, ': KAROSERI MAJ');
    s.set(4, 0, 'Periode').set(4, 2, `: ${period}`);
    s.set(4, 15, 'Ket:\nNilai 1 : Sangat Kurang\nNilai 2 : Kurang\nNilai 3 : Cukup\nNilai 4 : Bagus\nNilai 5 : Sangat Bagus', {
        font: { sz: 10 }, al: { v: 'center', wrap: 1 }, bd: border
    });
    mergeWithBorder(4, 15, 7, 19);

    s.set(6, 0, 'NO', tableHead);
    mergeWithBorder(6, 0, 7, 0);
    s.set(6, 1, 'KRITERIA', tableHead);
    mergeWithBorder(6, 1, 7, 2);
    s.set(6, 3, 'DEPT', tableHead);
    if (deptCount > 1) mergeWithBorder(6, 3, 6, averageCol - 1);
    s.set(6, averageCol, 'AVG', tableHead);
    mergeWithBorder(6, averageCol, 7, averageCol);
    D.departments.forEach((department, index) => {
        s.set(7, 3 + index, MONTHLY_REPORT_DEPT_LABEL[department] || department, tableHead);
    });
    R5.forEach((criterion, index) => {
        const row = 8 + index, excelRow = row + 1, firstDeptCol = col(3), lastDeptCol = col(averageCol - 1);
        s.set(row, 0, index + 1, tableHead);
        s.set(row, 1, criterion, { ...tableHead, al: { h: 'left', v: 'center', wrap: 1 } });
        mergeWithBorder(row, 1, row, 2);
        D.departments.forEach((_, deptIndex) => {
            s.set(row, 3 + deptIndex, D.scores[deptIndex][index], numberCell);
        });
        s.set(row, averageCol, D.criterionAverages[index], averageCell, `AVERAGE(${firstDeptCol}${excelRow}:${lastDeptCol}${excelRow})`);
    });
    s.set(14, 0, 'RATA-RATA', { font: { sz: 14 }, al: center, bd: border });
    mergeWithBorder(14, 0, 14, 2);
    D.departments.forEach((_, index) => {
        const letter = col(3 + index);
        s.set(14, 3 + index, D.departmentAverages[index], averageCell, `AVERAGE(${letter}9:${letter}14)`);
    });
    s.set(14, averageCol, rd2(mean(D.departmentAverages.filter(value => value != null))), overallAverageCell,
        `AVERAGE(${col(3)}15:${col(averageCol - 1)}15)`);

    ['DEPT', 'TEMUAN', 'FOLLOW UP', '%'].forEach((header, index) => {
        s.set(16, 17 + index, header, tableHead);
    });
    D.findings.forEach((item, index) => {
        const row = 17 + index, excelRow = row + 1, deptLabel = MONTHLY_REPORT_DEPT_LABEL[item.department] || item.department,
            summaryCell = { font: { sz: 12 }, al: center, bd: border };
        s.set(row, 17, deptLabel, { ...summaryCell, al: { h: 'left', v: 'center' } });
        s.set(row, 18, item.total, summaryCell);
        s.set(row, 19, item.completed, summaryCell);
        s.set(row, 20, item.rate, { ...summaryCell, fmt: '0%' }, `IFERROR(T${excelRow}/S${excelRow},0)`);
    });

    let chartWidth = 0;
    for (let c = 0; c <= lastCol; c++) chartWidth += s.colPx(c);
    s.chart({
        sheet: sheetName, catCol: 'B', r1: 9, r2: 14, hr: 8, cats: R5,
        title: `Monthly Report Patrol 5R&K3 ${period}`, gapWidth: 216,
        series: D.departments.map((department, index) => ({
            col: col(3 + index), name: MONTHLY_REPORT_DEPT_LABEL[department] || department,
            vals: D.scores[index], color: MONTHLY_REPORT_DEPT_COLOR[department] || PALX[index % PALX.length]
        }))
    }, 30, s.topPx(15) + 4, Math.max(560, chartWidth - 22), 420);
    XL.download(`LAPORAN BULANAN PATROL 5R&LK3 ${period}.xlsx`, { sheets: [s] });
}
function inspectionPdfHtml(records, scope, month) {
    const D = inspectionGraphicData(records, scope, month);
    const titleDept = D.dept;
    const all = mean(D.bags.flatMap(b => b.v.filter(v => v != null)));
    let h = `<div class="pr"><h1 class="c">HASIL SAFETY PATROL 5RK3 ${esc(titleDept)}</h1>
    <div class="rt">Periode : ${esc(ML(month))}</div>
    <table class="gt"><tr><th></th><th>TARGET</th>${D.bags.map(b => `<th>${esc(b.b.toUpperCase())}</th>`).join('')}<th colspan="2">AVERAGE</th></tr>
    ${R5.map((r, i) => `<tr><td class="l"><b>${esc(r)}</b></td><td>${TARGET}</td>${D.bags.map(b => `<td>${cm(b.v[i])}</td>`).join('')}${i === 0 ? `<td rowspan="6" class="ov">${cm(all)}</td>` : ''}<td>${cm(mean(D.bags.map(b => b.v[i]).filter(v => v != null)))}</td></tr>`).join('')}
    <tr><td colspan="2"><b>AVERAGE</b></td>${D.bags.map(b => `<td>${cm(mean(b.v.filter(v => v != null)))}</td>`).join('')}<td></td><td></td></tr></table>
    <div class="chs">${D.bags.map((b, i) => svgChart('HASIL SAFETY PATROL 5RK3 ', `${b.b.toUpperCase()} ${titleDept}`, R5, b.v, scope === '__ALL__' ? (bcol(b.b) || PALX[i % PALX.length]) : bcx(b.b), b.b.toUpperCase())).join('')}</div>
    <div class="sig"><div><div>Dibuat oleh,</div><div class="sp"></div><div class="nm"><b><u>${esc((SHEStorage.getJSON('she_sign') || SIGN0).n1)}</u></b></div><div>${esc((SHEStorage.getJSON('she_sign') || SIGN0).j1)}</div></div><div><div>Menyetujui,</div><div class="sp"></div><div class="nm"><u>${esc((SHEStorage.getJSON('she_sign') || SIGN0).n2)}</u></div><div>${esc((SHEStorage.getJSON('she_sign') || SIGN0).j2)}</div></div></div></div>`;
    return h;
}
function exportInspectionPdf(records, scope, month) {
    if (!guardReportExport()) return;
    if (!document.getElementById('prStyle2')) document.head.insertAdjacentHTML('beforeend', `<style id="prStyle2">#printArea{display:none}@page{size:A4 landscape;margin:7mm}@media print{body>*:not(#printArea){display:none!important}#printArea{display:block!important}#printArea *{-webkit-print-color-adjust:exact;print-color-adjust:exact}.pr{font-family:"Times New Roman",serif;color:#000}.pr h1{font-size:19px;margin:0 0 4px}.pr .c{text-align:center}.pr .rt{text-align:right;font-weight:700;font-size:13px;margin-bottom:4px}.pr table{border-collapse:collapse;width:100%}.pr th,.pr td{border:1px solid #000;padding:5px;text-align:center;font-size:11px}</style>`);
    let pa = document.getElementById('printArea'); if (!pa) { document.body.insertAdjacentHTML('beforeend', '<div id="printArea"></div>'); pa = document.getElementById('printArea') }
    pa.innerHTML = inspectionPdfHtml(records, scope, month);
    document.title = `HASIL INSPEKSI ${month} (${scope === '__ALL__' ? 'Semua Departemen' : scope})`;
    window.addEventListener('afterprint', () => { pa.innerHTML = '' }, { once: true });
    setTimeout(() => window.print(), 250);
}
function exportInspectionNow() {
    if (!guardReportExport()) return;
    if (!IEXP) return;
    const records = inspectionRecords(IEXP.p5, '__ALL__', IEXP.month);
    if (!records.length) return alert('Tidak ada hasil inspeksi untuk pilihan ini.');
    if (IEXP.kind === 'excel') exportInspectionExcel(records, IEXP.month);
    else exportInspectionPdf(records, '__ALL__', IEXP.month);
    document.getElementById('inspExpDlg').close();
}
// ================= POPUP EXPORT =================
let EXP = null;
function openExport(kind, p5) {
    if (!guardReportExport()) return;
    let dg = document.getElementById('expDlg'); if (!dg) { document.body.insertAdjacentHTML('beforeend', '<dialog id="expDlg" style="width:min(520px,94vw)"></dialog>'); dg = document.getElementById('expDlg') }
    const dep = '__ALL__',
        months = [...new Set(p5.map(x => x.date.slice(0, 7)))].sort().reverse();
    EXP = { kind, p5, dept: dep, month: months[0] || today().slice(0, 7) };
    const sg = SHEStorage.getJSON('she_sign') || SIGN0;
    dg.innerHTML = `<h3 style="margin:0 0 4px">${kind === 'excel' ? '⬇ Export Excel' : '🖨 Export PDF'} — Hasil Temuan</h3><p style="margin:0 0 6px;color:var(--mut);font-size:12.5px">Unduh satu atau <b>semua departemen</b> pada <b>satu bulan</b> inspeksi. Semua bagian dan temuan pada pilihan tersebut akan masuk dalam satu file, ${kind === 'excel' ? 'masing-masing pada sheet tersendiri' : 'masing-masing pada halaman tersendiri'}.</p>
 <div class="grid g2" style="gap:10px"><div><label>Departemen</label><select id="exDept" onchange="expSet('dept',this.value)"><option value="__ALL__" selected>Semua Departemen</option>${deptOpts('')}</select></div><div><label>Bulan inspeksi</label><select id="exMonth" onchange="expSet('month',this.value)">${months.length ? months.map(month => `<option value="${month}" ${month === EXP.month ? 'selected' : ''}>${ML(month)}</option>`).join('') : `<option value="${EXP.month}">${ML(EXP.month)}</option>`}</select></div></div>
 <div id="exInfo" style="margin:10px 0 0;font-size:12.5px"></div>
 <div class="grid g2" style="gap:10px"><div><label>Dibuat oleh (nama)</label><input id="exN1" value="${esc(sg.n1)}"></div><div><label>Jabatan</label><input id="exJ1" value="${esc(sg.j1)}"></div><div><label>Menyetujui (nama)</label><input id="exN2" value="${esc(sg.n2)}"></div><div><label>Jabatan</label><input id="exJ2" value="${esc(sg.j2)}"></div></div>
 <div style="margin-top:18px;display:flex;gap:8px;justify-content:flex-end"><button class="btn g" onclick="expDlg.close()">Batal</button><button class="btn" id="exGo" onclick="expGo()">Export ${kind === 'excel' ? 'Excel' : 'PDF'}</button></div>`;
    dg.showModal(); expInfo()
}
function expSet(k, v) {
    EXP[k] = v;
    if (k === 'dept') {
        const months = [...new Set(EXP.p5.filter(x => v === '__ALL__' || AR(x.bag).d === v).map(x => x.date.slice(0, 7)))].sort().reverse();
        EXP.month = months[0] || EXP.month;
        document.getElementById('exMonth').innerHTML = months.length
            ? months.map(month => `<option value="${month}" ${month === EXP.month ? 'selected' : ''}>${ML(month)}</option>`).join('')
            : `<option value="${EXP.month}">${ML(EXP.month)}</option>`;
    }
    expInfo();
}
function expInfo() {
    const reports = periodDepartments(EXP.p5, EXP.month, EXP.dept),
        bags = reports.flatMap(report => report.bags),
        tm = bags.reduce((a, b) => a + b.tm.length, 0);
    document.getElementById('exInfo').innerHTML = bags.length
        ? `<span style="color:#0c7a55">✔ ${reports.length} departemen · ${bags.length} bagian diinspeksi (${bags.map(b => esc(b.b)).join(', ')}) · ${tm} temuan</span>`
        : `<span style="color:var(--bad)">⚠ Tidak ada inspeksi ${EXP.dept === '__ALL__' ? 'untuk semua departemen' : esc(EXP.dept)} pada bulan ini.</span>`;
}
async function expGo() {
    if (!guardReportExport()) return;
    const sg = { n1: exN1.value, j1: exJ1.value, n2: exN2.value, j2: exJ2.value };
    try { SHEStorage.setJSON('she_sign', sg) } catch (e) { console.error('Tanda tangan laporan tidak tersimpan.', e); alert('Tanda tangan laporan tidak tersimpan. Proses export tetap dilanjutkan.') }
    const reports = periodDepartments(EXP.p5, EXP.month, EXP.dept);
    if (!reports.length) return alert(`Tidak ada inspeksi ${EXP.dept === '__ALL__' ? 'untuk semua departemen' : EXP.dept} pada ${periodLabel(EXP.month)}.`);
    const b = document.getElementById('exGo'); b.disabled = true; b.textContent = 'Memproses…';
    try { if (EXP.kind === 'excel') await exportExcelDay(EXP.p5, EXP.month, EXP.dept, sg); else exportPdfDay(EXP.p5, EXP.month, EXP.dept, sg); document.getElementById('expDlg').close() } catch (e) { console.error(e); alert('Gagal membuat file: ' + e.message) } finally { b.disabled = false; b.textContent = 'Export ' + (EXP.kind === 'excel' ? 'Excel' : 'PDF') }
}
