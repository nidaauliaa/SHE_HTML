/*!
 * accident-report.js — Laporan bulanan kecelakaan kerja (SHE New Armada)
 *
 * Menghasilkan workbook .xlsx 3 sheet dari data form MAJ-SHE-F-004:
 *   1. Performance K3             (kalender + monitoring keselamatan kerja)
 *   2. Record <tahun>             (laporan bulanan, 1 kasus = 3 baris)
 *   3. Grafik Jumlah Kecelakaan   (tabel Ringan/Sedang/Berat + grafik kolom)
 *
 * Browser : butuh ExcelJS + JSZip (global), expose window.AccidentReport
 * Node    : require('./accident-report.js')  (butuh paket exceljs & jszip)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('exceljs'), require('jszip'));
  else root.AccidentReport = factory(root.ExcelJS, root.JSZip);
}(typeof self !== 'undefined' ? self : this, function (ExcelJS, JSZip) {
  'use strict';

  /* ------------------------------------------------------------------ */
  /*  Konstanta                                                          */
  /* ------------------------------------------------------------------ */
  const DEPARTMENTS = [
    'MARKETING & SALES', 'ENGINEERING & MAINTENANCE', 'PRODUCTION BUS DEPT', 'PRODUCTION MINIBUS DEPT',
    'PRODUCTION BOX & HD DEPT', 'PRODUCTION COMPONENT & SUPPORT DEPT.', 'FINANCE & ACC DIV',
    'PURCHASING & IT DIV', 'HC&GA DIV.', 'STP PLANT'
  ];
  const MONTHS = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];
  const MONTH_ABBR = ['JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN', 'JUL', 'AGT', 'SEP', 'OKT', 'NOV', 'DES'];
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  // Jenis Kecelakaan (bagian atas form) -> status warna
  const JENIS_TO_COLOR = { kembali: 'kuning', cuti: 'orange', rs: 'merah' };
  const COLORS = {
    kuning: { label: 'KUNING', argb: 'FFFFFF00', text: 'FF000000', rank: 1, sev: 'RINGAN' },
    orange: { label: 'ORANGE', argb: 'FFFFC000', text: 'FF000000', rank: 2, sev: 'SEDANG' },
    merah: { label: 'MERAH', argb: 'FFFF0000', text: 'FFFFFFFF', rank: 3, sev: 'BERAT' },
    hijau: { label: 'HIJAU', argb: 'FF00B050', text: 'FFFFFFFF', rank: 0, sev: '' }
  };
  const KNOWN_WORKDAYS = { 2025: [19, 20, 19, 16, 20, 19, 23, 22, 20, 23, 21, 21] }; // diambil dari laporan 2025

  const DEFAULT_SETTINGS = {
    target: '',
    city: 'Magelang',
    jamPerHari: 8,
    notice: '',
    workdays: {},
    signers: {
      disetujui: { role: 'Manager SHE', name: 'Bambang S.' },
      diperiksa: { role: 'SHE', name: 'Aditya S' },
      dibuat: { role: 'Staff SHE', name: 'Fahmi' }
    }
  };

  /* ------------------------------------------------------------------ */
  /*  Helper umum                                                        */
  /* ------------------------------------------------------------------ */
  const pad2 = n => String(n).padStart(2, '0');
  const parseISO = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; };
  const utcDate = p => new Date(Date.UTC(p.y, p.m - 1, p.d));
  const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dayDiff = (a, b) => Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86400000);
  const titleCase = s => s.charAt(0) + s.slice(1).toLowerCase();
  const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colLetter = n => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  const addr = (r, c, abs) => abs ? `$${colLetter(c)}$${r}` : `${colLetter(c)}${r}`;
  const qSheet = n => `'${String(n).replace(/'/g, "''")}'`;
  const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };

  function defaultWorkdays(year) {
    if (KNOWN_WORKDAYS[year]) return KNOWN_WORKDAYS[year].slice();
    const out = [];
    for (let m = 1; m <= 12; m++) {
      let n = 0;
      for (let d = 1; d <= daysInMonth(year, m); d++) { const wd = new Date(Date.UTC(year, m - 1, d)).getUTCDay(); if (wd !== 0 && wd !== 6) n++; }
      out.push(n);
    }
    return out;
  }

  function tenureText(th, bln) {
    th = num(th); bln = num(bln);
    if (!th && !bln) return '';
    const a = [];
    if (th) a.push(th + ' th');
    if (bln) a.push(bln + ' bln');
    return a.join(' ');
  }
  function lostText(r) {
    if (r.lostValue === '' || r.lostValue == null) return '';
    return `${r.lostValue} ${r.lostUnit === 'hari' ? 'hari' : 'jam'}`;
  }
  function lostMinutes(r, jamPerHari) {
    const v = parseFloat(r.lostValue);
    if (!isFinite(v)) return 0;
    return Math.round(r.lostUnit === 'hari' ? v * (jamPerHari || 8) * 60 : v * 60);
  }

  // Normalisasi 1 record form -> objek siap laporan
  function norm(r, jamPerHari) {
    const date = parseISO(r.tanggal || r.incidentDate);
    let color = JENIS_TO_COLOR[r.jenis];
    if (!color && r.colorStatus) {
      const c = String(r.colorStatus).toLowerCase();
      color = /merah/.test(c) ? 'merah' : /or[as]nge/.test(c) ? 'orange' : /kuning/.test(c) ? 'kuning' : '';
    }
    color = color || 'kuning';
    const actions = [];
    (r.tindakan || []).forEach(t => { if (t && String(t.tindakan || '').trim()) actions.push(String(t.tindakan).trim()); });
    (r.usulan || []).forEach(t => { if (t && String(t.tindakan || '').trim()) actions.push(String(t.tindakan).trim()); });
    const schedules = (r.usulan || []).map(u => parseISO(u && u.schedule)).filter(Boolean).sort((a, b) => dayDiff(b, a));
    const targetDate = schedules.length ? schedules[schedules.length - 1] : parseISO(r.targetDate);
    const jam = /^(\d{1,2}):(\d{2})/.exec(r.jam || r.incidentTime || '');
    return {
      raw: r,
      date,
      color,
      klas: r.klas === 'I' ? 'I' : 'A',
      nama: r.nama || r.subject || '',
      nik: r.nik || r.victimNIK || '',
      dept: r.dept || r.department || '',
      seksi: r.seksi || r.bagian || '',
      atasan: (r.ttd && r.ttd.frm) || r.supervisor || '',
      kronologi: r.kronologi || r.chronology || '',
      jenisKec: r.jenisKec || r.accidentType || '',
      actions,
      targetDate,
      biaya: r.biaya === '' || r.biaya == null ? null : num(r.biaya),
      lostText: lostText(r),
      lostMin: lostMinutes(r, jamPerHari),
      lamaKerja: tenureText(r.masaKerjaTh, r.masaKerjaBln),
      usia: r.usia === '' || r.usia == null ? '' : `${r.usia} th`,
      jamValue: jam ? (+jam[1] * 60 + +jam[2]) / 1440 : null,
      jamText: jam ? `${pad2(jam[1])}:${jam[2]}` : '',
      keterangan: r.keterangan || r.description || '',
      evidence: r.evidence || r.repairEvidence || '',
      lokasi: r.lokasi || '',
      p3kTempat: r.p3kTempat || [],
      masaKerjaText: tenureText(r.masaKerjaTh, r.masaKerjaBln),
      createdAt: r.createdAt || ''
    };
  }

  /* ------------------------------------------------------------------ */
  /*  Model laporan (murni, bisa dipakai juga untuk ringkasan di UI)     */
  /* ------------------------------------------------------------------ */
  function buildModel(records, opts) {
    opts = opts || {};
    const settings = Object.assign({}, DEFAULT_SETTINGS, opts.settings || {});
    settings.signers = Object.assign({}, DEFAULT_SETTINGS.signers, (opts.settings && opts.settings.signers) || {});
    const year = opts.year;
    const upto = Math.min(12, Math.max(1, opts.uptoMonth || 12));
    const jph = num(settings.jamPerHari) || 8;
    const all = (records || []).map(r => norm(r, jph));
    const cases = all
      .filter(c => c.date && c.date.y === year && c.date.m <= upto)
      .sort((a, b) => dayDiff(b.date, a.date) || String(a.createdAt).localeCompare(String(b.createdAt)));
    const acc = cases.filter(c => c.klas === 'A');
    const inc = cases.filter(c => c.klas === 'I');

    const wd = (settings.workdays && settings.workdays[year] && settings.workdays[year].length === 12)
      ? settings.workdays[year].map(num) : defaultWorkdays(year);
    const z = () => Array(12).fill(0);
    const accM = z(), incM = z(), ringan = z(), sedang = z(), berat = z();
    acc.forEach(c => {
      const i = c.date.m - 1; accM[i]++;
      if (c.color === 'kuning') ringan[i]++; else if (c.color === 'orange') sedang[i]++; else berat[i]++;
    });
    inc.forEach(c => { incM[c.date.m - 1]++; });
    const jhktk = wd.map((v, i) => i < upto ? Math.max(0, v - accM[i]) : null);

    const status = { merah: 0, orange: 0, kuning: 0, hijau: 0 };
    acc.forEach(c => { status[c.color]++; });
    status.hijau = jhktk.reduce((s, v) => s + (v || 0), 0);

    const deptCounts = DEPARTMENTS.map(d => acc.filter(c => c.dept === d).length);
    const lossMin = acc.reduce((s, c) => s + c.lostMin, 0);
    const lossCost = acc.reduce((s, c) => s + (c.biaya || 0), 0);

    const dayColor = {};
    acc.forEach(c => {
      const k = `${c.date.m}-${c.date.d}`;
      if (!dayColor[k] || COLORS[c.color].rank > COLORS[dayColor[k]].rank) dayColor[k] = c.color;
    });

    // Safety day record
    const today = opts.today || (() => { const n = new Date(); return { y: n.getFullYear(), m: n.getMonth() + 1, d: n.getDate() }; })();
    const asOf = (today.y === year && today.m === upto) ? today : { y: year, m: upto, d: daysInMonth(year, upto) };
    const dates = [...new Set(acc.map(c => `${c.date.y}-${pad2(c.date.m)}-${pad2(c.date.d)}`))].sort().map(parseISO);
    const start = { y: year, m: 1, d: 1 };
    let current, best = 0, prev = start;
    if (!dates.length) { current = dayDiff(start, asOf) + 1; best = current; }
    else {
      dates.forEach((d, i) => { best = Math.max(best, dayDiff(i ? prev : start, d)); prev = d; });
      current = dayDiff(dates[dates.length - 1], asOf);
      best = Math.max(best, current);
    }
    current = Math.max(0, current); best = Math.max(0, best);

    // Kejadian sedang-berat bulan berjalan (bulan terakhir)
    const ketCases = acc.filter(c => c.date.m === upto && (c.color === 'orange' || c.color === 'merah'));
    const ket = ketCases.length ? ketCases[ketCases.length - 1] : null;

    return {
      year, upto, settings, wd, cases, acc, inc, accM, incM, ringan, sedang, berat, jhktk,
      status, deptCounts, lossMin, lossCost, dayColor, current, best, ket,
      totalAcc: acc.length, asOf
    };
  }

  /* ------------------------------------------------------------------ */
  /*  Gaya sel                                                           */
  /* ------------------------------------------------------------------ */
  const BLACK = { argb: 'FF000000' };
  const side = (style, argb) => ({ style, color: { argb: argb || 'FF000000' } });
  function put(ws, r, c, v, st) {
    const cell = ws.getCell(r, c);
    if (v !== undefined && v !== null) cell.value = v;
    applyStyle(cell, st || {});
    return cell;
  }
  function applyStyle(cell, st) {
    if (st.font) cell.font = Object.assign({ name: 'Arial', size: 10, color: BLACK }, st.font);
    if (st.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.fill } };
    if (st.al) cell.alignment = st.al;
    if (st.nf) cell.numFmt = st.nf;
  }
  // Merge + gaya + border (per sisi) untuk seluruh area
  function area(ws, r1, c1, r2, c2, v, st) {
    st = st || {};
    if (r1 !== r2 || c1 !== c2) ws.mergeCells(r1, c1, r2, c2);
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const cell = ws.getCell(r, c);
        if (st.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.fill } };
        if (st.box) {
          const s = side(st.box === 'all' ? 'thin' : st.box, st.boxColor);
          const b = {};
          if (st.box === 'all' || c === c1) b.left = s;
          if (st.box === 'all' || c === c2) b.right = s;
          if (st.box === 'all' || r === r1) b.top = s;
          if (st.box === 'all' || r === r2) b.bottom = s;
          cell.border = b;
        }
        if (st.bottom && r === r2) cell.border = Object.assign({}, cell.border, { bottom: side(st.bottom) });
      }
    }
    const m = ws.getCell(r1, c1);
    if (v !== undefined && v !== null) m.value = v;
    if (st.font) m.font = Object.assign({ name: 'Arial', size: 10, color: BLACK }, st.font);
    if (st.al) m.alignment = st.al;
    if (st.nf) m.numFmt = st.nf;
    return m;
  }
  // Perbaiki border: gunakan sisi tipis pada seluruh sel (mode 'all')
  function gridBox(st) { return Object.assign({}, st, { box: 'all' }); }

  const CENTER = { horizontal: 'center', vertical: 'middle', wrapText: true };
  const LEFT = { horizontal: 'left', vertical: 'middle', wrapText: true };
  const RIGHT = { horizontal: 'right', vertical: 'middle' };

  /* ------------------------------------------------------------------ */
  /*  Util gambar                                                        */
  /* ------------------------------------------------------------------ */
  function dataUrlParts(u) {
    const m = /^data:image\/(png|jpe?g|gif);base64,(.+)$/i.exec(String(u || ''));
    if (!m) return null;
    return { ext: m[1].toLowerCase().replace('jpg', 'jpeg'), b64: m[2] };
  }
  function b64ToBytes(b64) {
    if (typeof Buffer !== 'undefined') return Buffer.from(b64, 'base64');
    const bin = atob(b64), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function imageSize(bytes, ext) {
    try {
      if (ext === 'png') return { w: (bytes[16] << 24 | bytes[17] << 16 | bytes[18] << 8 | bytes[19]) >>> 0, h: (bytes[20] << 24 | bytes[21] << 16 | bytes[22] << 8 | bytes[23]) >>> 0 };
      if (ext === 'jpeg') {
        let i = 2;
        while (i < bytes.length) {
          if (bytes[i] !== 0xFF) { i++; continue; }
          const mk = bytes[i + 1];
          if (mk >= 0xC0 && mk <= 0xCF && mk !== 0xC4 && mk !== 0xC8 && mk !== 0xCC) return { h: bytes[i + 5] << 8 | bytes[i + 6], w: bytes[i + 7] << 8 | bytes[i + 8] };
          i += 2 + (bytes[i + 2] << 8 | bytes[i + 3]);
        }
      }
    } catch (e) { /* fallthrough */ }
    return { w: 4, h: 3 };
  }
  function addImage(wb, dataUrl) {
    const p = dataUrlParts(dataUrl);
    if (!p) return null;
    const bytes = b64ToBytes(p.b64);
    const id = wb.addImage({ base64: `data:image/${p.ext};base64,${p.b64}`, extension: p.ext });
    return Object.assign({ id }, imageSize(bytes, p.ext));
  }
  function fitInto(w, h, maxW, maxH) {
    const k = Math.min(maxW / w, maxH / h, 1e9);
    return { w: Math.round(w * k), h: Math.round(h * k) };
  }

  /* ------------------------------------------------------------------ */
  /*  SHEET 1 — Performance K3                                           */
  /* ------------------------------------------------------------------ */
  function buildPerformanceSheet(wb, model, logos, charts, helperRefs) {
    const NAME = 'Performance K3';
    const ws = wb.addWorksheet(NAME, {
      views: [{ showGridLines: false, zoomScale: 80 }],
      properties: { tabColor: { argb: 'FF00B050' } }
    });
    const { year, upto, settings } = model;
    const LAST = 62;                       // kolom terakhir (BJ)
    ws.getColumn(1).width = 1.5;
    for (let c = 2; c <= 38; c++) ws.getColumn(c).width = 3.6;
    ws.getColumn(39).width = 2;
    for (let c = 40; c <= 61; c++) ws.getColumn(c).width = 4.3;
    ws.getColumn(LAST).width = 1.5;

    const F = (o) => Object.assign({ name: 'Arial', size: 10 }, o);
    const thinAll = { box: 'all' };

    /* ---- Judul & logo ---- */
    area(ws, 1, 13, 1, 50, 'PERFORMANCE K3', { font: F({ size: 24, bold: true }), al: CENTER });
    area(ws, 2, 13, 2, 50, 'MONITORING KESELAMATAN KERJA', { font: F({ size: 20, bold: true }), al: CENTER });
    ws.getRow(1).height = 32; ws.getRow(2).height = 28;
    if (logos && logos.armada) {
      const img = addImage(wb, logos.armada);
      if (img) { const s = fitInto(img.w, img.h, 190, 70); ws.addImage(img.id, { tl: { col: 1.2, row: 0.25 }, ext: { width: s.w, height: s.h } }); }
    }
    if (logos && logos.k3) {
      const img = addImage(wb, logos.k3);
      if (img) { const s = fitInto(img.w, img.h, 90, 80); ws.addImage(img.id, { tl: { col: 55.2, row: 0.2 }, ext: { width: s.w, height: s.h } }); }
    }

    /* ---- Info kiri atas ---- */
    const info = [
      ['BULAN (YTD)', `${MONTHS[upto - 1]} ${year}`],
      ['SAFETY DAY RECORD (BERJALAN)', `${model.current} HARI`],
      ['SAFETY DAY RECORD (TERBAIK)', `${model.best} HARI`],
      ['JUMLAH KECELAKAAN KERJA *)', model.totalAcc]
    ];
    info.forEach((row, i) => {
      const r = 4 + i;
      area(ws, r, 2, r, 11, row[0], { font: F({ bold: true }), al: RIGHT });
      put(ws, r, 12, ':', { font: F({ bold: true }), al: CENTER });
      area(ws, r, 13, r, 20, row[1], { font: F({ bold: true, size: 11 }), al: { horizontal: 'left', vertical: 'middle' }, bottom: 'thin' });
    });
    // Target
    area(ws, 5, 40, 5, 54, 'TARGET HARI KERJA TANPA KECELAKAAN :', { font: F({ bold: true }), al: RIGHT });
    area(ws, 5, 55, 5, 57, settings.target === '' || settings.target == null ? null : num(settings.target), { font: F({ bold: true }), al: CENTER, box: 'thin' });
    area(ws, 5, 58, 5, 61, 'HARI KERJA', { font: F({ bold: true }), al: { horizontal: 'left', vertical: 'middle' } });

    /* ---- Tabel jumlah kecelakaan per bulan ---- */
    const HDR_FILL = 'FFD9D9D9';
    area(ws, 9, 2, 9, 11, 'BULAN', { font: F({ bold: true }), al: CENTER, fill: HDR_FILL, box: 'all' });
    area(ws, 10, 2, 10, 11, 'JUMLAH KECELAKAAN', { font: F({ bold: true }), al: CENTER, fill: HDR_FILL, box: 'all' });
    const monthCols = [];                     // kolom master tiap bulan di tabel atas
    for (let m = 0; m < 12; m++) {
      const c = 12 + m * 2; monthCols.push(c);
      area(ws, 9, c, 9, c + 1, MONTH_ABBR[m], { font: F({ bold: true }), al: CENTER, fill: HDR_FILL, box: 'all' });
      area(ws, 10, c, 10, c + 1, m < upto ? model.accM[m] : null, { font: F(), al: CENTER, box: 'all' });
    }
    area(ws, 9, 36, 9, 38, 'TOTAL', { font: F({ bold: true }), al: CENTER, fill: HDR_FILL, box: 'all' });
    area(ws, 10, 36, 10, 38, { formula: `SUM(${monthCols.map(c => addr(10, c)).join(',')})`, result: model.totalAcc }, { font: F({ bold: true }), al: CENTER, box: 'all' });
    ws.getRow(9).height = 20; ws.getRow(10).height = 22;

    /* ---- Status kecelakaan terkini ---- */
    area(ws, 12, 2, 12, 11, 'STATUS KECELAKAAN (TERKINI)', { font: F({ bold: true }), al: { horizontal: 'left', vertical: 'middle' } });
    ['merah', 'orange', 'kuning', 'hijau'].forEach((k, i) => {
      const r = 13 + i;
      area(ws, r, 2, r, 6, COLORS[k].label, { font: F(), al: RIGHT });
      put(ws, r, 7, ':', { font: F({ bold: true }), al: CENTER });
      area(ws, r, 8, r, 9, model.status[k], { font: F({ bold: true }), al: CENTER, box: 'thin' });
      area(ws, r, 10, r, 11, null, { fill: COLORS[k].argb, box: 'thin' });
      ws.getRow(r).height = 17;
    });

    /* ---- Istilah status ---- */
    area(ws, 18, 2, 18, 11, 'ISTILAH STATUS KECELAKAAN', { font: F({ bold: true }), al: { horizontal: 'left', vertical: 'middle' } });
    const legend = [
      ['HIJAU', 'FF00B050', 'FFFFFFFF', 'TIDAK TERJADI KECELAKAAN KERJA\n(Nihil kecelakaan / bekerja aman 24 jam)'],
      ['KUNING', 'FFFFFF00', 'FF000000', 'TERJADI KECELAKAAN KERJA\n(Ringan; korban dapat bekerja kembali)'],
      ['ORANGE', 'FFFFC000', 'FF000000', 'TERJADI KECELAKAAN KERJA\n(Sedang; korban dirawat / mendapat cuti dokter ≤ 2 hari kerja)'],
      ['MERAH', 'FFFF0000', 'FFFFFFFF', 'TERJADI KECELAKAAN KERJA\n(Berat; korban kecelakaan kerja dirawat di Rumah Sakit > 2 hari kerja) / Meninggal Dunia'],
      ['JHK', 'FF00B0F0', 'FF000000', 'Jumlah hari kerja sesuai kalender kerja perusahaan'],
      ['JHKTK', 'FF000080', 'FFFFFFFF', 'Jumlah hari kerja tanpa kecelakaan']
    ];
    legend.forEach((it, i) => {
      const r = 19 + i * 4;
      area(ws, r, 3, r, 7, it[0], { font: F({ bold: true, color: { argb: it[2] } }), al: CENTER, fill: it[1], box: 'thin' });
      area(ws, r + 1, 2, r + 2, 11, it[3], { font: F({ size: 8 }), al: { horizontal: 'left', vertical: 'top', wrapText: true } });
    });

    /* ---- Kalender ---- */
    const WD = ['S', 'S', 'R', 'K', 'J', 'S', 'M'];
    const CAL_BORDER = { top: side('thin', 'FFBFBFBF'), left: side('thin', 'FFBFBFBF'), bottom: side('thin', 'FFBFBFBF'), right: side('thin', 'FFBFBFBF') };
    for (let m = 1; m <= 12; m++) {
      const bi = m - 1, r0 = 12 + Math.floor(bi / 3) * 9, c0 = 13 + (bi % 3) * 8;
      area(ws, r0, c0, r0, c0 + 5, MONTHS[bi], { font: F({ bold: true, size: 10 }), al: CENTER, fill: HDR_FILL, box: 'thin' });
      put(ws, r0, c0 + 6, model.wd[bi], { font: F({ bold: true, size: 9 }), al: CENTER, fill: HDR_FILL });
      ws.getCell(r0, c0 + 6).border = { top: side('thin'), bottom: side('thin'), right: side('thin'), left: side('thin') };
      for (let k = 0; k < 7; k++) {
        put(ws, r0 + 1, c0 + k, WD[k], { font: F({ size: 8, bold: true, color: { argb: k >= 5 ? 'FFFF0000' : 'FF595959' } }), al: CENTER });
      }
      const first = (new Date(Date.UTC(year, bi, 1)).getUTCDay() + 6) % 7;   // Senin = 0
      const dim = daysInMonth(year, m);
      for (let w = 0; w < 6; w++) for (let k = 0; k < 7; k++) {
        const day = w * 7 + k - first + 1, cell = ws.getCell(r0 + 2 + w, c0 + k);
        cell.border = CAL_BORDER;
        if (day < 1 || day > dim) continue;
        const col = model.dayColor[`${m}-${day}`];
        cell.value = day;
        cell.alignment = CENTER;
        cell.font = F({ size: 9, bold: !!col, color: { argb: col ? COLORS[col].text : (k >= 5 ? 'FFFF0000' : 'FF000000') } });
        if (col) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS[col].argb } };
      }
    }

    /* ---- Departemen / Divisi ---- */
    area(ws, 12, 40, 12, 51, 'DEPARTEMEN / DIV.', { font: F({ bold: true }), al: { horizontal: 'left', vertical: 'middle' }, fill: HDR_FILL, box: 'thin' });
    area(ws, 12, 52, 12, 54, 'JUMLAH', { font: F({ bold: true }), al: CENTER, fill: HDR_FILL, box: 'thin' });
    DEPARTMENTS.forEach((d, i) => {
      const r = 13 + i;
      area(ws, r, 40, r, 51, `${i + 1}. ${d}`, { font: F({ size: 9 }), al: { horizontal: 'left', vertical: 'middle' }, bottom: 'hair' });
      area(ws, r, 52, r, 54, model.deptCounts[i], { font: F({ bold: true }), al: CENTER, box: 'thin' });
    });
    area(ws, 23, 40, 23, 51, 'TOTAL KEJADIAN KECELAKAAN *)', { font: F({ bold: true, size: 9 }), al: { horizontal: 'left', vertical: 'middle' } });
    area(ws, 23, 52, 23, 54, { formula: `SUM(${addr(13, 52)}:${addr(22, 52)})`, result: model.deptCounts.reduce((a, b) => a + b, 0) }, { font: F({ bold: true }), al: CENTER, box: 'thin', fill: HDR_FILL });
    area(ws, 24, 40, 24, 51, 'TOTAL LOSS TIME AKIBAT KECELAKAAN *) (MENIT)', { font: F({ bold: true, size: 9 }), al: { horizontal: 'left', vertical: 'middle' } });
    area(ws, 24, 52, 24, 54, model.lossMin, { font: F({ bold: true }), al: CENTER, box: 'thin', nf: '#,##0' });
    area(ws, 25, 40, 25, 51, 'TOTAL LOSS COST AKIBAT KECELAKAAN *) (RP)', { font: F({ bold: true, size: 9 }), al: { horizontal: 'left', vertical: 'middle' } });
    area(ws, 25, 52, 25, 54, model.lossCost, { font: F({ bold: true, size: 9 }), al: CENTER, box: 'thin', nf: '#,##0' });
    ws.getRow(23).height = 17; ws.getRow(24).height = 26; ws.getRow(25).height = 26;

    /* ---- KET : kejadian sedang - berat bulan berjalan ---- */
    area(ws, 27, 40, 27, 61, 'KET.', { font: F({ bold: true, underline: true }), al: { horizontal: 'left', vertical: 'middle' } });
    area(ws, 28, 40, 28, 61, 'KEJADIAN KECELAKAAN SEDANG - BERAT BULAN BERJALAN :', { font: F({ bold: true, size: 9 }), al: { horizontal: 'left', vertical: 'middle' } });
    const k = model.ket;
    const ketRows = [
      ['DEPARTEMEN', k ? k.dept : '-'],
      ['SEKSI', k ? k.seksi : '-'],
      ['MASA KERJA', k && k.masaKerjaText ? k.masaKerjaText : '-'],
      ['LOKASI KERJA', k && k.lokasi ? k.lokasi : '-'],
      ['WAKTU KEJADIAN', k && k.jamText ? `${k.jamText} WIB` : '-']
    ];
    ketRows.forEach((row, i) => {
      const r = 29 + i;
      area(ws, r, 40, r, 46, row[0], { font: F({ size: 9 }), al: { horizontal: 'left', vertical: 'middle' } });
      put(ws, r, 47, ':', { font: F({ size: 9 }), al: CENTER });
      area(ws, r, 48, r, 61, row[1], { font: F({ size: 9, bold: true }), al: { horizontal: 'left', vertical: 'middle' }, bottom: 'hair' });
    });
    area(ws, 34, 40, 34, 61, 'EVAKUASI PENANGANAN', { font: F({ size: 9 }), al: { horizontal: 'left', vertical: 'middle' } });
    const places = [['lokasi', 'P3K'], ['poliklinik', 'Poliklinik'], ['rs', 'Rumah Sakit']];
    const evFont = (strike) => ({ name: 'Arial', size: 9, bold: !strike && !!k, strike: !!strike });
    const rich = [{ text: '( ', font: evFont(false) }];
    places.forEach((p, i) => {
      const chosen = k && k.p3kTempat.indexOf(p[0]) >= 0;
      rich.push({ text: p[1], font: evFont(k && !chosen) });
      if (i < places.length - 1) rich.push({ text: ' / ', font: evFont(false) });
    });
    rich.push({ text: ' )  * CORET YG TAK PERLU', font: evFont(false) });
    area(ws, 35, 40, 35, 61, { richText: rich }, { al: { horizontal: 'left', vertical: 'middle' } });
    area(ws, 36, 40, 36, 61, '*) SAMPAI DENGAN AKHIR BULAN BERJALAN', { font: F({ size: 8, italic: true }), al: { horizontal: 'left', vertical: 'middle' } });
    area(ws, 37, 40, 37, 46, '(MENIT)', { font: F({ size: 9 }), al: { horizontal: 'left', vertical: 'middle' } });
    put(ws, 37, 47, ':', { font: F({ size: 9 }), al: CENTER });
    area(ws, 37, 48, 37, 61, k ? k.lostMin : '-', { font: F({ size: 9, bold: true }), al: { horizontal: 'left', vertical: 'middle' }, bottom: 'hair', nf: '#,##0' });
    area(ws, 38, 40, 38, 46, '( RP )', { font: F({ size: 9 }), al: { horizontal: 'left', vertical: 'middle' } });
    put(ws, 38, 47, ':', { font: F({ size: 9 }), al: CENTER });
    area(ws, 38, 48, 38, 61, k && k.biaya != null ? k.biaya : '-', { font: F({ size: 9, bold: true }), al: { horizontal: 'left', vertical: 'middle' }, bottom: 'hair', nf: '#,##0' });
    // kotak pembungkus KET
    for (let r = 27; r <= 38; r++) {
      const l = ws.getCell(r, 40), rr = ws.getCell(r, 61);
      l.border = Object.assign({}, l.border, { left: side('thin') });
      rr.border = Object.assign({}, rr.border, { right: side('thin') });
    }
    for (let c = 40; c <= 61; c++) {
      const t = ws.getCell(27, c), b = ws.getCell(38, c);
      t.border = Object.assign({}, t.border, { top: side('thin') });
      b.border = Object.assign({}, b.border, { bottom: side('thin') });
    }

    /* ---- Notice ---- */
    area(ws, 40, 40, 40, 61, 'Notice :', { font: F({ bold: true, underline: true }), al: { horizontal: 'left', vertical: 'middle' }, box: 'thin' });
    area(ws, 41, 40, 47, 61, settings.notice || null, { font: F({ size: 9 }), al: { horizontal: 'left', vertical: 'top', wrapText: true }, box: 'thin' });
    for (let c = 40; c <= 61; c++) { const t = ws.getCell(40, c); t.border = Object.assign({}, t.border, { bottom: undefined }); }

    /* ---- Perbandingan JHK & JHKTK ---- */
    area(ws, 49, 2, 49, 38, 'PERBANDINGAN JML HARI KERJA & JML HARI KERJA TANPA KECELAKAAN', { font: F({ bold: true, size: 11 }), al: CENTER });
    area(ws, 50, 2, 50, 11, year, { font: F({ bold: true }), al: CENTER, fill: HDR_FILL, box: 'all' });
    const rowDefs = [['JHK', 51], ['JHKTK', 52], ['ACC', 53], ['INC', 54]];
    rowDefs.forEach(([lab, r]) => area(ws, r, 2, r, 11, lab, { font: F({ bold: true }), al: CENTER, box: 'all', fill: lab === 'JHK' ? 'FF00B0F0' : lab === 'JHKTK' ? 'FF000080' : lab === 'ACC' ? 'FFFF0000' : 'FFBFBFBF' }));
    ws.getCell(52, 2).font = F({ bold: true, color: { argb: 'FFFFFFFF' } });
    ws.getCell(53, 2).font = F({ bold: true, color: { argb: 'FFFFFFFF' } });
    for (let m = 0; m < 12; m++) {
      const c = monthCols[m], on = m < upto;
      area(ws, 50, c, 50, c + 1, MONTH_ABBR[m], { font: F({ bold: true }), al: CENTER, fill: HDR_FILL, box: 'all' });
      area(ws, 51, c, 51, c + 1, model.wd[m], { font: F(), al: CENTER, box: 'all' });
      area(ws, 52, c, 52, c + 1, on ? { formula: `${addr(51, c)}-${addr(53, c)}`, result: model.jhktk[m] } : null, { font: F(), al: CENTER, box: 'all' });
      area(ws, 53, c, 53, c + 1, on ? { formula: `${addr(10, c)}`, result: model.accM[m] } : null, { font: F(), al: CENTER, box: 'all' });
      area(ws, 54, c, 54, c + 1, on ? model.incM[m] : null, { font: F(), al: CENTER, box: 'all' });
    }
    area(ws, 50, 36, 50, 38, 'TOTAL', { font: F({ bold: true }), al: CENTER, fill: HDR_FILL, box: 'all' });
    const sumOf = (r) => `SUM(${monthCols.map(c => addr(r, c)).join(',')})`;
    area(ws, 51, 36, 51, 38, { formula: sumOf(51), result: model.wd.reduce((a, b) => a + b, 0) }, { font: F({ bold: true }), al: CENTER, box: 'all' });
    area(ws, 52, 36, 52, 38, { formula: sumOf(52), result: model.jhktk.reduce((a, b) => a + (b || 0), 0) }, { font: F({ bold: true }), al: CENTER, box: 'all' });
    area(ws, 53, 36, 53, 38, { formula: sumOf(53), result: model.totalAcc }, { font: F({ bold: true }), al: CENTER, box: 'all' });
    area(ws, 54, 36, 54, 38, { formula: sumOf(54), result: model.incM.reduce((a, b) => a + b, 0) }, { font: F({ bold: true }), al: CENTER, box: 'all' });
    for (let r = 50; r <= 54; r++) ws.getRow(r).height = 18;

    /* ---- Data bantu grafik (kolom rapat, di luar area cetak) ---- */
    const HC = 65;       // kolom BM
    ws.getColumn(HC).width = 12;
    for (let c = HC + 1; c <= HC + 12; c++) ws.getColumn(c).width = 7;
    put(ws, 49, HC, 'Data grafik (otomatis dari tabel di kiri — tidak ikut dicetak)', { font: F({ size: 8, italic: true, color: { argb: 'FF7F7F7F' } }) });
    const helperRows = [['BULAN', null], ['JHK', 51], ['JHKTK', 52], ['ACC', 53], ['INC', 54]];
    helperRows.forEach(([lab, srcRow], i) => {
      const r = 50 + i;
      put(ws, r, HC, lab, { font: F({ size: 8, bold: true, color: { argb: 'FF7F7F7F' } }) });
      for (let m = 0; m < 12; m++) {
        const c = HC + 1 + m;
        if (srcRow === null) put(ws, r, c, MONTH_ABBR[m], { font: F({ size: 8, color: { argb: 'FF7F7F7F' } }), al: CENTER });
        else {
          const val = srcRow === 51 ? model.wd[m] : srcRow === 52 ? model.jhktk[m] : srcRow === 53 ? model.accM[m] : model.incM[m];
          const on = m < upto || srcRow === 51;
          put(ws, r, c, on ? { formula: addr(srcRow, monthCols[m]), result: val } : null, { font: F({ size: 8, color: { argb: 'FF7F7F7F' } }), al: CENTER });
        }
      }
    });
    helperRefs.k3 = { sheet: NAME, catRow: 50, c1: HC + 1, c2: HC + 12, labelCol: HC };

    /* ---- Tanda tangan ---- */
    const now = new Date();
    const dateTxt = `${settings.city || 'Magelang'}, ${titleCase(MONTHS[now.getMonth()])} ${now.getFullYear()}`;
    area(ws, 66, 40, 66, 61, dateTxt, { font: F({ bold: true }), al: { horizontal: 'left', vertical: 'middle' } });
    const sg = [[40, 46, 'Disetujui', settings.signers.disetujui], [47, 53, 'Diperiksa', settings.signers.diperiksa], [54, 61, 'Dibuat', settings.signers.dibuat]];
    sg.forEach(([c1, c2, head, who]) => {
      area(ws, 67, c1, 67, c2, head, { font: F({ bold: true }), al: CENTER, box: 'thin' });
      area(ws, 68, c1, 71, c2, null, { box: 'thin' });
      area(ws, 72, c1, 72, c2, who.role, { font: F({ size: 9 }), al: CENTER, box: 'thin' });
      area(ws, 73, c1, 73, c2, who.name, { font: F({ size: 9, bold: true }), al: CENTER, box: 'thin' });
    });
    ws.getRow(66).height = 20; for (let r = 68; r <= 71; r++) ws.getRow(r).height = 18;

    /* ---- Grafik (ditambahkan setelah file dibuat) ---- */
    charts.push({
      sheetName: NAME,
      from: { col: 1, row: 55 }, to: { col: 38, row: 74 },
      xml: () => comboChartXml({
        title: `DATA KECELAKAAN ${year}`,
        sheet: NAME, ref: helperRefs.k3, model
      })
    });

    ws.pageSetup = { paperSize: 8, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true, margins: { left: 0.3, right: 0.3, top: 0.3, bottom: 0.3, header: 0.2, footer: 0.2 }, printArea: `A1:${colLetter(LAST)}75` };
    return ws;
  }

  /* ------------------------------------------------------------------ */
  /*  SHEET 2 — Record                                                   */
  /* ------------------------------------------------------------------ */
  function buildRecordSheet(wb, model) {
    const NAME = `Record ${model.year}`;
    const ws = wb.addWorksheet(NAME, {
      views: [{ state: 'frozen', xSplit: 2, ySplit: 7, showGridLines: false, zoomScale: 80 }],
      properties: { tabColor: { argb: 'FFFF0000' } }
    });
    const widths = [7, 30, 14, 16, 14, 56, 22, 11, 5, 5, 12, 34, 14, 26, 14, 8, 11, 9, 9, 8, 12, 14, 24];
    widths.forEach((w, i) => ws.getColumn(i + 1).width = w);
    const TNR = (o) => Object.assign({ name: 'Times New Roman', size: 12 }, o);
    const HF = { name: 'Arial Narrow', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
    const RED = 'FFFF0000';
    const LASTC = 23;

    area(ws, 1, 1, 3, LASTC, `LAPORAN BULANAN KESELAMATAN KERJA (TAHUN ${model.year})`, { font: { name: 'Times New Roman', size: 22, bold: true }, al: CENTER, box: 'thin' });
    area(ws, 5, 2, 5, 4, `MONTH TO DATE : ${MONTHS[model.upto - 1]} ${model.year}`, { font: { name: 'Arial Narrow', size: 11, bold: true }, al: { horizontal: 'left', vertical: 'middle' } });
    ws.getRow(5).height = 18;

    // Header 2 baris
    const hdr = [
      [1, 'NO', null], [2, 'NAMA KORBAN', 'NIK'], [3, 'TANGGAL', 'KEJADIAN'], [4, 'BAGIAN', '(SEKSI)'], [5, 'ATASAN', 'YBS'],
      [6, 'KRONOLOGI', null], [7, 'JENIS KECELAKAAN', null]
    ];
    hdr.forEach(([c, a, b]) => {
      if (b) { area(ws, 6, c, 6, c, a, { font: HF, al: CENTER, fill: RED, box: 'thin' }); area(ws, 7, c, 7, c, b, { font: HF, al: CENTER, fill: RED, box: 'thin' }); }
      else area(ws, 6, c, 7, c, a, { font: HF, al: CENTER, fill: RED, box: 'thin' });
    });
    area(ws, 6, 8, 6, 10, 'STATUS', { font: HF, al: CENTER, fill: RED, box: 'thin' });
    [['WARNA', 8], ['A', 9], ['I', 10]].forEach(([t, c]) => area(ws, 7, c, 7, c, t, { font: HF, al: CENTER, fill: RED, box: 'thin' }));
    area(ws, 6, 11, 6, 12, 'TINDAKAN', { font: HF, al: CENTER, fill: RED, box: 'thin' });
    area(ws, 7, 11, 7, 12, 'PERBAIKAN DAN PENCEGAHAN', { font: HF, al: CENTER, fill: RED, box: 'thin' });
    area(ws, 6, 13, 7, 13, 'TARGET', { font: HF, al: CENTER, fill: RED, box: 'thin' });
    area(ws, 6, 14, 7, 14, 'EVIDENCE PERBAIKAN', { font: HF, al: CENTER, fill: RED, box: 'thin' });
    area(ws, 6, 15, 7, 15, 'BIAYA', { font: HF, al: CENTER, fill: RED, box: 'thin' });
    area(ws, 6, 16, 7, 17, 'LOST TIME', { font: HF, al: CENTER, fill: RED, box: 'thin' });
    area(ws, 6, 18, 7, 19, 'LAMA KERJA (BLN)', { font: HF, al: CENTER, fill: RED, box: 'thin' });
    area(ws, 6, 20, 7, 20, 'USIA', { font: HF, al: CENTER, fill: RED, box: 'thin' });
    area(ws, 6, 21, 7, 21, 'JAM KECELAKAAN (WIB)', { font: HF, al: CENTER, fill: RED, box: 'thin' });
    area(ws, 6, 22, 7, 23, 'KETERANGAN', { font: HF, al: CENTER, fill: RED, box: 'thin' });
    ws.getRow(6).height = 24; ws.getRow(7).height = 24;

    const byMonth = Array.from({ length: 12 }, () => []);
    model.cases.forEach(c => byMonth[c.date.m - 1].push(c));
    const LH = 15.5;                     // tinggi 1 baris teks (pt)
    const lines = (txt, w) => String(txt || '').split('\n').reduce((s, p) => s + Math.max(1, Math.ceil(p.length / Math.max(4, w * 1.05))), 0);
    let r = 8, no = 0;

    for (let m = 1; m <= model.upto; m++) {
      area(ws, r, 1, r, 2, `${MONTHS[m - 1]} ${model.year}`, { font: TNR({ bold: true, size: 13 }), al: CENTER, fill: 'FF00FF00', box: 'thin' });
      ws.getRow(r).height = 20; r++;
      const list = byMonth[m - 1];
      if (!list.length) {
        area(ws, r, 1, r + 2, 1, null, { box: 'thin' });
        area(ws, r, 2, r + 2, 2, 'ZERO ACCIDENT', { font: TNR({ bold: true }), al: CENTER, box: 'thin' });
        area(ws, r, 3, r + 2, LASTC, null, { box: 'thin' });
        for (let k = 0; k < 3; k++) ws.getRow(r + k).height = 18;
        r += 3; continue;
      }
      list.forEach(cs => {
        no++;
        const r0 = r, r2 = r + 2;
        const act = cs.actions.map((t, i) => cs.actions.length > 1 ? `${i + 1}. ${t}` : t).join('\n');
        const hasImg = !!dataUrlParts(cs.evidence);
        const need = Math.max(
          lines(cs.kronologi, widths[5]), lines(act, widths[10] + widths[11]), lines(cs.keterangan, widths[21] + widths[22]),
          lines(cs.jenisKec, widths[6]), lines(cs.nama, widths[1]) + 2
        ) * LH + 6;
        const total = Math.max(need, hasImg ? 118 : 0, 3 * 18);
        for (let k = 0; k < 3; k++) ws.getRow(r0 + k).height = total / 3;

        const base = { font: TNR(), al: { horizontal: 'left', vertical: 'middle', wrapText: true }, box: 'thin' };
        const ctr = Object.assign({}, base, { al: { horizontal: 'center', vertical: 'middle', wrapText: true } });
        area(ws, r0, 1, r2, 1, pad2(no), Object.assign({}, ctr));
        area(ws, r0, 2, r0, 2, cs.nama, Object.assign({}, base, { al: { horizontal: 'left', vertical: 'bottom', wrapText: true } }));
        area(ws, r0 + 1, 2, r0 + 1, 2, cs.nik || null, Object.assign({}, base, { al: { horizontal: 'left', vertical: 'top' } }));
        area(ws, r2, 2, r2, 2, null, base);
        ws.getCell(r0, 2).border = { left: side('thin'), right: side('thin'), top: side('thin') };
        ws.getCell(r0 + 1, 2).border = { left: side('thin'), right: side('thin') };
        ws.getCell(r2, 2).border = { left: side('thin'), right: side('thin'), bottom: side('thin') };
        area(ws, r0, 3, r2, 3, utcDate(cs.date), Object.assign({}, ctr, { nf: 'dd-mmm-yy' }));
        area(ws, r0, 4, r2, 4, cs.seksi, ctr);
        area(ws, r0, 5, r2, 5, cs.atasan, ctr);
        area(ws, r0, 6, r2, 6, cs.kronologi, base);
        area(ws, r0, 7, r2, 7, cs.jenisKec, ctr);
        area(ws, r0, 8, r2, 8, COLORS[cs.color].label.charAt(0) + COLORS[cs.color].label.slice(1).toLowerCase(), Object.assign({}, ctr, { fill: COLORS[cs.color].argb, font: TNR({ bold: true, color: { argb: COLORS[cs.color].text } }) }));
        area(ws, r0, 9, r2, 9, cs.klas === 'A' ? 'V' : null, Object.assign({}, ctr, { font: TNR({ bold: true }) }));
        area(ws, r0, 10, r2, 10, cs.klas === 'I' ? 'V' : null, Object.assign({}, ctr, { font: TNR({ bold: true }) }));
        area(ws, r0, 11, r2, 12, act || null, base);
        area(ws, r0, 13, r2, 13, cs.targetDate ? utcDate(cs.targetDate) : null, Object.assign({}, ctr, { nf: 'dd-mmm-yy' }));
        area(ws, r0, 14, r2, 14, null, ctr);
        area(ws, r0, 15, r2, 15, cs.biaya, Object.assign({}, ctr, { nf: '#,##0' }));
        area(ws, r0, 16, r2, 17, cs.lostText || null, ctr);
        area(ws, r0, 18, r2, 19, cs.lamaKerja || null, ctr);
        area(ws, r0, 20, r2, 20, cs.usia || null, ctr);
        area(ws, r0, 21, r2, 21, cs.jamValue, Object.assign({}, ctr, { nf: 'hh:mm' }));
        area(ws, r0, 22, r2, 23, cs.keterangan || null, base);
        if (hasImg) {
          const img = addImage(wb, cs.evidence);
          if (img) {
            const s = fitInto(img.w, img.h, 170, Math.max(40, total * 1.333 - 10));
            ws.addImage(img.id, { tl: { col: 13 + 0.04, row: r0 - 1 + 0.05 }, ext: { width: s.w, height: s.h } });
          }
        }
        r += 3;
      });
      // jarak antar bulan
    }
    ws.pageSetup = { paperSize: 8, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, printTitlesRow: '6:7', margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 } };
    return ws;
  }

  /* ------------------------------------------------------------------ */
  /*  SHEET 3 — Grafik Jumlah Kecelakaan                                 */
  /* ------------------------------------------------------------------ */
  function buildGrafikSheet(wb, model, charts) {
    const NAME = 'Grafik Jumlah Kecelakaan';
    const ws = wb.addWorksheet(NAME, { views: [{ showGridLines: false }], properties: { tabColor: { argb: 'FF2E75B6' } } });
    ws.getColumn(1).width = 2;
    ws.getColumn(2).width = 24;
    for (let c = 3; c <= 14; c++) ws.getColumn(c).width = 9;
    ws.getColumn(15).width = 11;
    const F = (o) => Object.assign({ name: 'Arial', size: 10 }, o);
    const NAVY = 'FF1F3864';

    area(ws, 1, 2, 1, 15, `JUMLAH KECELAKAAN PT. MAJ ${model.year}`, { font: F({ size: 14, bold: true, color: { argb: NAVY } }), al: { horizontal: 'left', vertical: 'middle' } });
    ws.getRow(1).height = 26;
    area(ws, 3, 2, 4, 2, 'STATUS KECELAKAAN', { font: F({ bold: true, color: { argb: 'FFFFFFFF' } }), al: CENTER, fill: NAVY, box: 'thin' });
    area(ws, 3, 3, 3, 14, 'JUMLAH KECELAKAAN', { font: F({ bold: true, color: { argb: 'FFFFFFFF' } }), al: CENTER, fill: NAVY, box: 'thin' });
    area(ws, 3, 15, 4, 15, 'TOTAL', { font: F({ bold: true, color: { argb: 'FFFFFFFF' } }), al: CENTER, fill: NAVY, box: 'thin' });
    const yy = String(model.year).slice(2);
    for (let m = 0; m < 12; m++) {
      put(ws, 4, 3 + m, `${MONTH_SHORT[m]}-${yy}`, { font: F({ bold: true }), al: CENTER, fill: 'FFD9E2F3' });
      ws.getCell(4, 3 + m).border = { top: side('thin'), bottom: side('thin'), left: side('thin'), right: side('thin') };
    }
    const rows = [['RINGAN', 'ringan', 'FFFFFF00', 'FF000000'], ['SEDANG', 'sedang', 'FFFFC000', 'FF000000'], ['BERAT', 'berat', 'FFFF0000', 'FFFFFFFF']];
    rows.forEach(([lab, key, fill, tc], i) => {
      const r = 5 + i;
      area(ws, r, 2, r, 2, lab, { font: F({ bold: true, color: { argb: tc } }), al: { horizontal: 'left', vertical: 'middle', indent: 1 }, fill, box: 'thin' });
      for (let m = 0; m < 12; m++) area(ws, r, 3 + m, r, 3 + m, m < model.upto ? model[key][m] : null, { font: F(), al: CENTER, box: 'thin' });
      area(ws, r, 15, r, 15, { formula: `SUM(${addr(r, 3)}:${addr(r, 14)})`, result: model[key].reduce((a, b) => a + b, 0) }, { font: F({ bold: true }), al: CENTER, box: 'thin', fill: 'FFF2F2F2' });
      ws.getRow(r).height = 20;
    });
    area(ws, 8, 2, 8, 2, 'TOTAL', { font: F({ bold: true }), al: { horizontal: 'left', vertical: 'middle', indent: 1 }, fill: 'FFF2F2F2', box: 'thin' });
    for (let m = 0; m < 12; m++) {
      const t = m < model.upto ? model.ringan[m] + model.sedang[m] + model.berat[m] : null;
      area(ws, 8, 3 + m, 8, 3 + m, m < model.upto ? { formula: `SUM(${addr(5, 3 + m)}:${addr(7, 3 + m)})`, result: t } : null, { font: F({ bold: true }), al: CENTER, fill: 'FFF2F2F2', box: 'thin' });
    }
    area(ws, 8, 15, 8, 15, { formula: `SUM(${addr(8, 3)}:${addr(8, 14)})`, result: model.totalAcc }, { font: F({ bold: true }), al: CENTER, fill: 'FFD9E2F3', box: 'thin' });
    ws.getRow(8).height = 20;
    area(ws, 9, 2, 9, 15, 'Keterangan: RINGAN = status KUNING · SEDANG = status ORANGE · BERAT = status MERAH (hanya kasus kategori Accident).', { font: F({ size: 8, italic: true, color: { argb: 'FF595959' } }), al: { horizontal: 'left', vertical: 'middle' } });

    charts.push({
      sheetName: NAME,
      from: { col: 1, row: 10 }, to: { col: 15, row: 33 },
      xml: () => columnChartXml({ title: `JUMLAH KECELAKAAN PT. MAJ ${model.year}`, sheet: NAME, model, yy })
    });
    ws.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true };
    return ws;
  }

  /* ------------------------------------------------------------------ */
  /*  XML grafik native                                                  */
  /* ------------------------------------------------------------------ */
  const NS = 'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const solid = argb => `<a:solidFill><a:srgbClr val="${argb.slice(-6)}"/></a:solidFill>`;
  const txPr = (sz, bold, color) => `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="${sz}" b="${bold ? 1 : 0}">${solid(color || 'FF404040')}<a:latin typeface="Arial"/></a:defRPr></a:pPr><a:endParaRPr lang="id-ID"/></a:p></c:txPr>`;
  const strRef = (f, arr) => `<c:strRef><c:f>${xmlEsc(f)}</c:f><c:strCache><c:ptCount val="${arr.length}"/>${arr.map((v, i) => `<c:pt idx="${i}"><c:v>${xmlEsc(v)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`;
  const numRef = (f, arr) => `<c:numRef><c:f>${xmlEsc(f)}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${arr.length}"/>${arr.map((v, i) => v == null ? '' : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef>`;
  const rangeRef = (sheet, r1, c1, r2, c2) => `${qSheet(sheet)}!${addr(r1, c1, true)}${(r1 !== r2 || c1 !== c2) ? ':' + addr(r2, c2, true) : ''}`;

  function dLbls(pos, color) {
    return `<c:dLbls><c:numFmt formatCode="0;-0;;" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr>${txPr(900, true, color)}<c:dLblPos val="${pos}"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`;
  }
  function barSer(i, s) {
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${strRef(s.nameRef, [s.name])}</c:tx><c:spPr>${solid(s.color)}<a:ln w="9525">${solid(s.outline || 'FF7F7F7F')}</a:ln></c:spPr><c:invertIfNegative val="0"/>${s.labels ? dLbls('outEnd') : ''}<c:cat>${strRef(s.catRef, s.cats)}</c:cat><c:val>${numRef(s.valRef, s.vals)}</c:val></c:ser>`;
  }
  function lineSer(i, s) {
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${strRef(s.nameRef, [s.name])}</c:tx><c:spPr><a:ln w="28575" cap="rnd">${solid(s.color)}<a:round/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr>${solid(s.color)}<a:ln w="9525">${solid('FFFFFFFF')}</a:ln></c:spPr></c:marker><c:cat>${strRef(s.catRef, s.cats)}</c:cat><c:val>${numRef(s.valRef, s.vals)}</c:val><c:smooth val="0"/></c:ser>`;
  }
  function axes(valTitle, valMax) {
    const grid = `<c:majorGridlines><c:spPr><a:ln w="6350">${solid('FFD9D9D9')}</a:ln></c:spPr></c:majorGridlines>`;
    const vtitle = valTitle ? `<c:title><c:tx><c:rich><a:bodyPr rot="-5400000" vert="horz"/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900" b="1"/></a:pPr><a:r><a:rPr lang="id-ID" sz="900" b="1"/><a:t>${xmlEsc(valTitle)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>` : '';
    return `<c:catAx><c:axId val="50010"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:numFmt formatCode="General" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln w="9525">${solid('FF7F7F7F')}</a:ln></c:spPr>${txPr(900, false)}<c:crossAx val="50020"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
      `<c:valAx><c:axId val="50020"/><c:scaling><c:orientation val="minMax"/>${valMax ? `<c:max val="${valMax}"/>` : ''}<c:min val="0"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>${grid}${vtitle}<c:numFmt formatCode="0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${txPr(900, false)}<c:crossAx val="50010"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`;
  }
  function chartSpace(title, plot, legendPos) {
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace ${NS}><c:roundedCorners val="0"/><c:chart><c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="1400" b="1"/></a:pPr><a:r><a:rPr lang="id-ID" sz="1400" b="1"><a:latin typeface="Arial"/></a:rPr><a:t>${xmlEsc(title)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plot}<c:spPr><a:noFill/></c:spPr></c:plotArea><c:legend><c:legendPos val="${legendPos || 'b'}"/><c:overlay val="0"/>${txPr(1000, false)}</c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr>${solid('FFFFFFFF')}<a:ln w="9525">${solid('FFBFBFBF')}</a:ln></c:spPr>${txPr(1000, false)}</c:chartSpace>`;
  }

  function columnChartXml({ title, sheet, model, yy }) {
    const cats = MONTH_SHORT.map(m => `${m}-${yy}`);
    const cfg = [['ringan', 5, 'FFFFFF00'], ['sedang', 6, 'FFF7860C'], ['berat', 7, 'FFFF0000']];
    const names = { ringan: 'RINGAN', sedang: 'SEDANG', berat: 'BERAT' };
    const ser = cfg.map(([k, row, color], i) => barSer(i, {
      name: names[k], nameRef: rangeRef(sheet, row, 2, row, 2), color, outline: color === 'FFFFFF00' ? 'FFBF9000' : 'FF7F7F7F', labels: true,
      catRef: rangeRef(sheet, 4, 3, 4, 14), cats, valRef: rangeRef(sheet, row, 3, row, 14), vals: model[k].map((v, m) => m < model.upto ? v : null)
    })).join('');
    const maxV = Math.max(1, ...model.ringan, ...model.sedang, ...model.berat);
    const plot = `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${ser}<c:gapWidth val="70"/><c:overlap val="-5"/><c:axId val="50010"/><c:axId val="50020"/></c:barChart>${axes('JUMLAH KECELAKAAN', maxV + 1 > 4 ? 0 : 4)}`;
    return chartSpace(title, plot, 'b');
  }

  function comboChartXml({ title, sheet, ref, model }) {
    const cats = MONTH_ABBR;
    const rowOf = { JHK: ref.catRow + 1, JHKTK: ref.catRow + 2, ACC: ref.catRow + 3, INC: ref.catRow + 4 };
    const mk = (key, color, vals, extra) => Object.assign({
      name: key, nameRef: rangeRef(sheet, rowOf[key], ref.labelCol, rowOf[key], ref.labelCol), color,
      catRef: rangeRef(sheet, ref.catRow, ref.c1, ref.catRow, ref.c2), cats,
      valRef: rangeRef(sheet, rowOf[key], ref.c1, rowOf[key], ref.c2), vals
    }, extra || {});
    const up = i => i < model.upto;
    const bars = [
      barSer(0, mk('JHKTK', 'FF00B050', model.jhktk, { labels: true })),
      barSer(1, mk('ACC', 'FFFF0000', model.accM.map((v, i) => up(i) ? v : null), { labels: true })),
      barSer(2, mk('INC', 'FF00B0F0', model.incM.map((v, i) => up(i) ? v : null), { labels: false }))
    ].join('');
    const line = lineSer(3, mk('JHK', 'FF2F5597', model.wd));
    const plot = `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${bars}<c:gapWidth val="60"/><c:overlap val="-5"/><c:axId val="50010"/><c:axId val="50020"/></c:barChart><c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${line}<c:marker val="1"/><c:axId val="50010"/><c:axId val="50020"/></c:lineChart>${axes('JUMLAH (HARI / KEJADIAN)', 0)}`;
    return chartSpace(title, plot, 'b');
  }

  /* ------------------------------------------------------------------ */
  /*  Suntik grafik ke dalam .xlsx                                       */
  /* ------------------------------------------------------------------ */
  async function injectCharts(buf, charts) {
    const zip = await JSZip.loadAsync(buf);
    const read = async p => zip.file(p) ? zip.file(p).async('string') : null;
    let ct = await read('[Content_Types].xml');
    const wbXml = await read('xl/workbook.xml');
    const wbRels = await read('xl/_rels/workbook.xml.rels');
    const sheetPath = {};
    (wbXml.match(/<sheet\b[^>]*>/g) || []).forEach(t => {
      const name = /name="([^"]*)"/.exec(t)[1].replace(/&amp;/g, '&').replace(/&apos;/g, "'");
      const rid = /r:id="([^"]*)"/.exec(t)[1];
      const rel = (wbRels.match(/<Relationship\b[^>]*>/g) || []).find(x => new RegExp(`Id="${rid}"`).test(x));
      const target = /Target="([^"]*)"/.exec(rel)[1].replace(/^\//, '').replace(/^xl\//, '');
      sheetPath[name] = 'xl/' + target;
    });
    const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
    const REL_T = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const addOverride = (part, type) => { if (ct.indexOf(`PartName="${part}"`) < 0) ct = ct.replace('</Types>', `<Override PartName="${part}" ContentType="${type}"/></Types>`); };

    const bySheet = {};
    charts.forEach((c, i) => { c.n = i + 1; (bySheet[c.sheetName] = bySheet[c.sheetName] || []).push(c); });

    for (const name of Object.keys(bySheet)) {
      const sp = sheetPath[name];
      const relPath = sp.replace('worksheets/', 'worksheets/_rels/') + '.rels';
      let sheetXml = await read(sp);
      let rels = await read(relPath);
      let drawingPath = null;
      const dm = /<drawing\b[^>]*r:id="([^"]+)"/.exec(sheetXml);
      if (dm && rels) {
        const rel = (rels.match(/<Relationship\b[^>]*>/g) || []).find(x => new RegExp(`Id="${dm[1]}"`).test(x));
        if (rel) drawingPath = 'xl/' + /Target="([^"]*)"/.exec(rel)[1].replace(/^\.\.\//, '').replace(/^\/?xl\//, '');
      }
      let drawingXml, drawingRels;
      const drawingRelPath = p => p.replace('drawings/', 'drawings/_rels/') + '.rels';
      if (drawingPath) {
        drawingXml = await read(drawingPath);
        drawingRels = await read(drawingRelPath(drawingPath)) || `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"></Relationships>`;
      } else {
        drawingPath = `xl/drawings/drawing${900 + bySheet[name][0].n}.xml`;
        drawingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"></xdr:wsDr>`;
        drawingRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"></Relationships>`;
        addOverride('/' + drawingPath, 'application/vnd.openxmlformats-officedocument.drawing+xml');
        rels = rels || `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL_NS}"></Relationships>`;
        const rid = 'rIdChartDrawing';
        rels = rels.replace('</Relationships>', `<Relationship Id="${rid}" Type="${REL_T}/drawing" Target="../drawings/${drawingPath.split('/').pop()}"/></Relationships>`);
        const tag = `<drawing r:id="${rid}"/>`;
        if (!/xmlns:r=/.test(sheetXml.slice(0, 600))) sheetXml = sheetXml.replace('<worksheet ', `<worksheet xmlns:r="${REL_T}" `);
        const m = /<(legacyDrawing|tableParts|extLst)\b/.exec(sheetXml);
        sheetXml = m ? sheetXml.slice(0, m.index) + tag + sheetXml.slice(m.index) : sheetXml.replace('</worksheet>', tag + '</worksheet>');
        zip.file(sp, sheetXml);
        zip.file(relPath, rels);
      }
      for (const c of bySheet[name]) {
        const chartPart = `xl/charts/chart${c.n}.xml`;
        zip.file(chartPart, c.xml());
        addOverride('/' + chartPart, 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml');
        const rid = `rIdChart${c.n}`;
        drawingRels = drawingRels.replace('</Relationships>', `<Relationship Id="${rid}" Type="${REL_T}/chart" Target="../charts/chart${c.n}.xml"/></Relationships>`);
        const anchor = `<xdr:twoCellAnchor><xdr:from><xdr:col>${c.from.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${c.from.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${c.to.col}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${c.to.row}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${2000 + c.n}" name="Grafik ${c.n}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="${REL_T}" r:id="${rid}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`;
        drawingXml = drawingXml.replace('</xdr:wsDr>', anchor + '</xdr:wsDr>');
      }
      zip.file(drawingPath, drawingXml);
      zip.file(drawingRelPath(drawingPath), drawingRels);
    }
    zip.file('[Content_Types].xml', ct);
    return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  /* ------------------------------------------------------------------ */
  /*  API publik                                                         */
  /* ------------------------------------------------------------------ */
  async function exportWorkbook(records, opts) {
    const model = buildModel(records, opts);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'SHE New Armada';
    wb.created = new Date();
    wb.calcProperties = { fullCalcOnLoad: true };
    const charts = [], helperRefs = {};
    buildPerformanceSheet(wb, model, (opts && opts.logos) || {}, charts, helperRefs);
    buildRecordSheet(wb, model);
    buildGrafikSheet(wb, model, charts);
    const buf = await wb.xlsx.writeBuffer();
    return injectCharts(buf, charts);
  }

  return {
    DEPARTMENTS, MONTHS, COLORS, JENIS_TO_COLOR, DEFAULT_SETTINGS,
    defaultWorkdays, buildModel, exportWorkbook,
    fileName: (year, upto) => `Laporan Bulanan Kecelakaan Kerja ${year} (s.d. ${titleCase(MONTHS[upto - 1])}).xlsx`
  };
}));
