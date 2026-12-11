// ===== Komponen bersama: filter, form input (skala + temuan), tab Temuan =====
const today = () => new Date().toISOString().slice(0, 10);
const ML = m => new Date(m + '-01').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
const od = t => ['open', 'diproses'].includes(t.status) && t.due && t.due < today();
const odDays = t => Math.floor((new Date(today()) - new Date(t.due)) / 864e5);
const deptOpts = (sel, ph) => (ph != null ? `<option value="">${ph}</option>` : '') + getDepts().map(d => `<option ${d === sel ? 'selected' : ''}>${esc(d)}</option>`).join('');
const bagOpts = (d, sel, ph) => (ph != null ? `<option value="">${ph}</option>` : '') + getAreas().filter(a => !d || a.d === d).map(a => `<option value="${esc(a.id)}" ${a.id === sel ? 'selected' : ''}>${esc(a.b)}${d ? '' : ' · ' + esc(a.d)}</option>`).join('');
const fmatch = (f, x) => (!f.from || x.date >= f.from) && (!f.to || x.date <= f.to) && (!f.dept || AR(x.bag).d === f.dept) && (!f.bag || x.bag === f.bag);
// kartu filter: f=objek state, n=nama variabelnya, cb=kode rerender
function fbar(f, n, cb, o = {}) {
  const z = {}; Object.keys(f).forEach(k => z[k] = '');
  const areas = o.areas || getAreas(), depts = [...new Set(areas.map(area => area.d))],
        deptOptions = (o.areas ? depts.map(d => `<option ${d === f.dept ? 'selected' : ''}>${esc(d)}</option>`).join('') : deptOpts(f.dept)),
        bagOptions = (o.areas ? areas.filter(area => !f.dept || area.d === f.dept).map(area => `<option value="${esc(area.id)}" ${area.id === f.bag ? 'selected' : ''}>${esc(area.b)}${f.dept ? '' : ' · ' + esc(area.d)}</option>`).join('') : bagOpts(f.dept, f.bag));
  return `<div class="card${o.compact ? ' compact-filter-card' : ''}"><div class="grid g4${o.compact ? ' compact-filter-grid' : ''}">${o.dates ? `<div><label>Dari tanggal</label><input type="date" value="${f.from || ''}" onchange="${n}.from=this.value;${cb}"></div><div><label>Sampai tanggal</label><input type="date" value="${f.to || ''}" onchange="${n}.to=this.value;${cb}"></div>` : ''}<div><label>Departemen</label><select onchange="${n}.dept=this.value;${n}.bag='';${cb}"><option value="">Semua departemen</option>${deptOptions}</select></div><div><label>Bagian</label><select onchange="${n}.bag=this.value;${cb}"><option value="">Semua bagian</option>${bagOptions}</select></div>${o.extra || ''}</div><div class="compact-filter-reset" style="margin-top:12px"><button class="btn g s" onclick="Object.assign(${n},${JSON.stringify(z).replace(/"/g, '&quot;')});${cb}">Reset filter</button></div></div>`
}
// ---- form input: skala di kanan pertanyaan + tombol temuan (halaman mendefinisikan: dr, lowFn, grpOf, qText, sum)
const SCL = ['Sangat Kurang', 'Kurang', 'Cukup', 'Bagus', 'Sangat Bagus'];
function qrow(id, lb, txt, st) {
  const cur = dr.sc[id];
  const o = st === 'ng' ? [['G', 'Good', 'sg'], ['NG', 'Not Good', 'sn']].map(([v, l, c]) => `<label><input type="radio" name="${id}" ${cur === v ? 'checked' : ''} onchange="setSc('${id}','${v}')"><span class="${c} wd">${l}</span></label>`).join('') : [1, 2, 3, 4, 5].map(n => `<label title="${SCL[n - 1]}"><input type="radio" name="${id}" ${cur === n ? 'checked' : ''} onchange="setSc('${id}',${n})"><span class="s${n}">${n}</span></label>`).join('') + `<label title="Tidak berlaku"><input type="radio" name="${id}" ${cur === 'NA' ? 'checked' : ''} onchange="setSc('${id}','NA')"><span class="sna">NA</span></label>`;
  return `<div class="q"><div class="qr"><p><b>${lb}</b> ${txt}</p><div class="scale">${o}</div><button class="btn g s" onclick="addTm('${id}')">📷 Temuan</button></div><div id="tm_${id}"></div></div>`
}
function setSc(id, val) {
  dr.sc[id] = val;
  if (val === 'NA') {
    dr.tm = dr.tm.filter(t => t.q !== id || !t.auto || tmPhotos(t).length || (t.ket || '').trim());
  }
  if (lowFn(val) && !dr.tm.some(t => t.q === id)) addTm(id, true);
  else tmq(id);
  sum();
}
function addTm(id, auto = false) { dr.tm.push({ id: uid(), q: id, r: grpOf(id), ket: '', fotos: [], auto }); tmq(id) }
const tf = (id, k, val) => { dr.tm.find(t => t.id === id)[k] = val };
function rmTm(id) { const t = dr.tm.find(z => z.id === id); dr.tm = dr.tm.filter(z => z.id !== id); tmq(t.q) }
const MAX_FINDING_IMAGE_BYTES = 5 * 1024 * 1024;
function imageFileError(files) {
  if (files.some(file => !file.type || !file.type.startsWith('image/'))) return 'Pilih file gambar dengan tipe yang didukung.';
  if (files.some(file => file.size > MAX_FINDING_IMAGE_BYTES)) return 'Ukuran setiap gambar maksimal 5 MB.';
  return '';
}
async function tp(id, el) {
  const files = Array.from(el.files || []);
  el.value = '';
  if (!files.length) return;
  const error = imageFileError(files);
  if (error) return alert(error);
  const t = dr.tm.find(z => z.id === id);
  try {
    t.fotos = tmPhotos(t).concat(await Promise.all(files.map(readPhoto)));
    delete t.foto;
    tmq(t.q);
  } catch (e) { alert(e.message || 'Gagal memuat gambar.'); }
}
function rmTmPhoto(id, index) {
  const t = dr.tm.find(z => z.id === id), photos = tmPhotos(t).slice();
  photos.splice(index, 1);
  t.fotos = photos;
  delete t.foto;
  tmq(t.q);
}
function tmq(id) {
  const e = document.getElementById('tm_' + id); if (!e) return; const need = lowFn(dr.sc[id]);
  e.innerHTML = dr.tm.filter(t => t.q === id).map(t => `<div class="find"><div class="tmg">
    <div><small>Foto temuan${need ? ' (wajib)' : ''}</small><input type="file" accept="image/*" multiple onchange="tp('${t.id}',this)">
      <div class="photo-gallery">${tmPhotos(t).map((src, i) => `<div class="photo-item"><img class="thumb" src="${src}" onclick="bigPhoto(this.src)"><button class="btn r s" onclick="rmTmPhoto('${t.id}',${i})" aria-label="Hapus foto">×</button></div>`).join('')}</div>
    </div><div><small>Keterangan temuan (wajib)</small><textarea placeholder="Temuannya apa? mis. APAR tertutup pintu" oninput="tf('${t.id}','ket',this.value)">${esc(t.ket)}</textarea></div>
    <button class="btn r s" onclick="rmTm('${t.id}')">Hapus temuan</button>
  </div></div>`).join('')
}
// validasi: nilai rendah wajib temuan berfoto. return pesan error / null
function chkTm(ids, txt) {
  for (const id of ids) if (lowFn(dr.sc[id])) {
    const L = dr.tm.filter(t => t.q === id); if (!L.length) return 'Nilai rendah wajib ada temuan (foto + keterangan):\n' + txt(id);
    if (L.some(t => !tmPhotos(t).length)) return 'Foto temuan wajib diisi untuk butir:\n' + txt(id); if (L.some(t => !(t.ket || '').trim())) return 'Keterangan temuan wajib diisi (tulis temuannya apa) untuk butir:\n' + txt(id)
  }
  if (dr.tm.some(t => !tmPhotos(t).length)) return 'Setiap temuan wajib disertai foto.'; return dr.tm.some(t => !(t.ket || '').trim()) ? 'Setiap temuan wajib disertai keterangan temuan.' : null
}
const packTm = () => dr.tm.map(t => ({ id: t.id, r: t.r, q: qText(t.q), ket: t.ket, perb: t.perb, pic: t.pic, due: t.due, fotos: tmPhotos(t), upds: [], status: 'open', history: [{ by: me().nama, at: new Date().toISOString(), change: 'Status awal: open.' }] }));
// ---- tab Temuan (dipakai Patrol 5R & modul lain). c:{el,get:()=>[{x,t}],grp,save,redo}
let tfl = { dept: '', bag: '', m: '', st: '' }, TMC = null, cur = null;
const FINDING_STATUS_LABEL = { open: 'Open', diproses: 'Diproses', selesai: 'Selesai', terverifikasi: 'Terverifikasi' };
const findingDateValid = value => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!value) return true;
  if (!match) return false;
  const date = new Date(+match[1], +match[2] - 1, +match[3]);
  return date.getFullYear() === +match[1] && date.getMonth() === +match[2] - 1 && date.getDate() === +match[3];
};
const findingHistoryRow = entry => `<tr><td>${new Date(entry.at).toLocaleString('id-ID')}</td><td>${esc(entry.by)}</td><td>${esc(entry.change)}</td></tr>`;
function temuanTab(c) {
  TMC = c; const module = c.moduleId || 'patrol5r', all = c.get().filter(r => canViewData(me(), r.x, module, c.data)), ms = [...new Set(all.map(r => r.x.date.slice(0, 7)))].sort(), nOd = all.filter(r => od(r.t)).length;
  const R = all.filter(({ x, t }) => (!tfl.dept || AR(x.bag).d === tfl.dept) && (!tfl.bag || x.bag === tfl.bag) && (!tfl.m || x.date.slice(0, 7) === tfl.m) && (!tfl.st || (tfl.st === 'overdue' ? od(t) : t.status === tfl.st))).sort((a, b) => b.x.date.localeCompare(a.x.date));
  const ex = `<div><label>Periode</label><select onchange="tfl.m=this.value;TMC.redo()"><option value="">Semua periode</option>${ms.map(m => `<option value="${m}" ${m === tfl.m ? 'selected' : ''}>${ML(m)}</option>`).join('')}</select></div><div><label>Status</label><select onchange="tfl.st=this.value;TMC.redo()">${[['', 'Semua status'], ['open', 'Open'], ['diproses', 'Diproses'], ['selesai', 'Selesai'], ['terverifikasi', 'Terverifikasi'], ['overdue', '⚠ Overdue']].map(([v, l]) => `<option value="${v}" ${v === tfl.st ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
  const filters = (nOd ? `<div class="alertbar finding-overdue-alert">⚠ <b>${nOd}</b> temuan masih open dan melewati due date <button class="btn s r" onclick="tfl.st='overdue';TMC.redo()">Tampilkan</button></div>` : '')
    + fbar(tfl, 'tfl', 'TMC.redo()', { extra: ex, areas: c.areas, compact: true });
  const findingExports = (c.exportFindings || c.exportFindingsPdf) ? `<div style="display:flex;justify-content:flex-end;gap:8px;margin:0 0 10px">
    ${c.exportFindings ? `<button class="btn patrol-export-btn" onclick="TMC.exportFindings()">Excel Temuan</button>` : ''}
    ${c.exportFindingsPdf ? `<button class="btn patrol-export-btn" onclick="TMC.exportFindingsPdf()">PDF Temuan</button>` : ''}
  </div>` : '';
  c.el.innerHTML = filters + findingExports + `<div class="card tw"><table class="finding-table"><thead><tr><th>Dept</th><th>Bagian</th><th>Temuan (foto)</th><th>Keterangan</th><th>Perbaikan</th><th>${esc(c.grp)}</th><th>PIC</th><th>Due date</th><th>Update (foto)</th><th>Status</th><th>Aksi</th></tr></thead><tbody>${R.map(({ x, t }) => {
    const finding = { x, t }, status = t.status || 'open', actionId = JSON.stringify(String(t.id)).replace(/"/g, '&quot;'),
      actions = [
        canUpdateFinding(me(), finding, c.data, module) && ['open', 'diproses'].includes(status) ? `<button class="btn g s" onclick="ed(${actionId})">Update</button>` : '',
        canVerifyFinding(me(), finding, c.data) && status === 'selesai' ? `<button class="btn s" onclick="verifyFinding(${actionId})">Verifikasi</button>` : ''
      ].filter(Boolean).join(' ');
    const findingPhotos = tmPhotos(t), updatePhotos = tmUpdatePhotos(t);
    return `<tr class="${od(t) ? 'odr' : ''}"><td>${esc(AR(x.bag).d || '-')}</td><td>${esc(AR(x.bag).b || '-')}<br><small style="color:var(--mut)">${esc(x.date)}</small></td>
      <td><div class="photo-gallery compact">${findingPhotos.map(src => `<img class="thumb" src="${esc(src)}" alt="Foto temuan" onclick="bigPhoto(this.src)">`).join('') || '-'}</div></td>
      <td>${t.ket ? esc(t.ket) : '-'}</td><td>${esc(t.perb || '-')}</td><td><span class="chip chipw">${esc(t.r || '-')}</span></td><td>${esc(t.pic || '-')}</td>
      <td class="${od(t) ? 'late' : ''}">${esc(t.due || '-')}${od(t) ? `<br><span class="pill open">OVERDUE ${odDays(t)} hari</span>` : ''}</td>
      <td><div class="photo-gallery compact">${updatePhotos.map(src => `<img class="thumb" src="${esc(src)}" alt="Foto update" onclick="bigPhoto(this.src)">`).join('') || '-'}</div></td>
      <td><span class="pill ${esc(status)}">${FINDING_STATUS_LABEL[status] || esc(status)}</span></td>
      <td><button class="btn g s" onclick="viewFindingHistory(${actionId})">Riwayat</button> ${actions}</td></tr>`;
  }).join('') || '<tr><td colspan="11">Belum ada temuan sesuai filter.</td></tr>'}</tbody></table></div>`;
}
function viewFinding(id) {
  const record = TMC && TMC.get().find(row => String(row.t.id) === String(id));
  if (!record || !canViewData(me(), record.x, TMC.moduleId || 'patrol5r', TMC.data)) return alert('Akses ditolak');
  const area = AR(record.x.bag), finding = record.t,
    photoList = (photos, label) => photos.length ? photos.map((src, index) => `<div class="photo-item"><img class="thumb" src="${esc(src)}" alt="${label} ${index + 1}" onclick="bigPhoto(this.src)"></div>`).join('') : '<span style="color:var(--mut)">Tidak ada foto.</span>',
    status = finding.status || 'open',
    actions = [
      canUpdateFinding(me(), record, TMC.data, TMC.moduleId || 'patrol5r') && ['open', 'diproses'].includes(status) ? `<button class="btn" onclick="document.getElementById('dg').close();ed(${JSON.stringify(String(finding.id)).replace(/"/g, '&quot;')})">Tambah Follow Up</button>` : '',
      canVerifyFinding(me(), record, TMC.data) && status === 'selesai' ? `<button class="btn" onclick="document.getElementById('dg').close();verifyFinding(${JSON.stringify(String(finding.id)).replace(/"/g, '&quot;')})">Verifikasi</button>` : ''
    ].filter(Boolean).join('');
  let dg = document.getElementById('dg');
  if (!dg) { document.body.insertAdjacentHTML('beforeend', '<dialog id="dg"></dialog>'); dg = document.getElementById('dg') }
  dg.innerHTML = `<h3>Bagian &amp; Temuan</h3><div class="card"><div><small>Bagian</small><b style="display:block">${esc(area.b)}</b></div>
    <hr style="margin:14px 0"><div><small>Temuan · ${esc(TMC.grp)}</small><b style="display:block;margin-top:4px">${esc(finding.r || '-')}</b><p>${esc(finding.q || '-')}</p><p>${esc(finding.ket || '-')}</p></div>
    <div style="margin-top:14px"><small>Foto temuan</small><div class="photo-gallery">${photoList(tmPhotos(finding), 'Foto temuan')}</div></div>
    <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:16px"><button class="btn g" onclick="document.getElementById('dg').close();viewFindingHistory(${JSON.stringify(String(finding.id)).replace(/"/g, '&quot;')})">Riwayat</button>${actions}<button class="btn g" onclick="document.getElementById('dg').close()">Tutup</button></div></div>`;
  dg.showModal();
}
function ed(id) {
  const record = TMC.get().find(r => r.t.id === id);
  if (!record || !['open', 'diproses'].includes(record.t.status) || !canUpdateFinding(me(), record, TMC.data, TMC.moduleId || 'patrol5r')) return alert('Akses ditolak');
  const t = record.t; cur = t; draftUpdatePhotos = tmUpdatePhotos(t).slice();
  curSnapshot = { due: t.due, upds: draftUpdatePhotos.slice(), status: t.status, history: [...(t.history || [])] };
  let dg = document.getElementById('dg'); if (!dg) { document.body.insertAdjacentHTML('beforeend', '<dialog id="dg"></dialog>'); dg = document.getElementById('dg') }
  const nextStatus = { open: 'diproses', diproses: 'selesai' }[t.status];
  dg.innerHTML = `<h3 style="margin-top:0">Update temuan</h3><label>Due date</label><input type="date" id="e3" value="${t.due || ''}"><label>Foto perbaikan (wajib saat menandai selesai)</label><input type="file" accept="image/*" multiple onchange="epk(this)"><div id="e4" class="photo-gallery"></div><label>Status</label><select id="e5"><option value="${t.status}" selected>${FINDING_STATUS_LABEL[t.status] || esc(t.status)}</option>${nextStatus ? `<option value="${nextStatus}">${FINDING_STATUS_LABEL[nextStatus]}</option>` : ''}</select><div style="margin-top:16px;display:flex;gap:8px;justify-content:flex-end"><button class="btn g" onclick="dg.close()">Batal</button><button class="btn" onclick="es()">Simpan</button></div>`;
  dg.showModal(); updatePhotoPreview();
}
let curSnapshot = null, draftUpdatePhotos = [];
function editableCurrentFinding() {
  if (!cur || !TMC) return null;
  const record = TMC.get().find(row => row.t.id === cur.id);
  return record && record.t === cur && ['open', 'diproses'].includes(cur.status) && canUpdateFinding(me(), record, TMC.data, TMC.moduleId || 'patrol5r') ? record : null;
}
function updatePhotoPreview() {
  const host = document.getElementById('e4');
  if (!host) return;
  host.innerHTML = draftUpdatePhotos.map((src, index) => `<div class="photo-item"><img class="thumb" src="${src}" onclick="bigPhoto(this.src)"><button class="btn r s" onclick="rmUpdatePhoto(${index})" aria-label="Hapus foto perbaikan">×</button></div>`).join('');
}
async function epk(el) {
  if (!editableCurrentFinding()) { el.value = ''; return alert('Akses ditolak'); }
  const files = Array.from(el.files || []);
  el.value = '';
  if (!files.length) return;
  const error = imageFileError(files);
  if (error) { el.value = ''; return alert(error); }
  try {
    const photos = await Promise.all(files.map(readPhoto));
    if (!editableCurrentFinding()) return alert('Akses ditolak');
    draftUpdatePhotos.push(...photos);
    updatePhotoPreview();
  } catch (e) { alert(e.message || 'Gagal memuat gambar.'); }
}
function rmUpdatePhoto(index) {
  if (!editableCurrentFinding()) return alert('Akses ditolak');
  draftUpdatePhotos.splice(index, 1);
  updatePhotoPreview();
}
function es() {
  if (!editableCurrentFinding()) return alert('Akses ditolak');
  const nextStatus = { open: 'diproses', diproses: 'selesai' }[cur.status];
  if (e5.value !== cur.status && e5.value !== nextStatus) return alert('Status temuan hanya dapat bergerak ke tahap berikutnya.');
  if (!findingDateValid(e3.value)) return alert('Tanggal target perbaikan tidak valid.');
  if (e5.value === 'selesai' && !draftUpdatePhotos.length) return alert('Foto perbaikan wajib diisi sebelum temuan ditandai selesai.');
  const changes = [];
  if ((cur.due || '') !== e3.value) changes.push('Due date diperbarui.');
  if (JSON.stringify(draftUpdatePhotos) !== JSON.stringify(curSnapshot.upds)) changes.push('Foto perbaikan diperbarui.');
  if (cur.status !== e5.value) changes.push(`Status: ${FINDING_STATUS_LABEL[cur.status]} → ${FINDING_STATUS_LABEL[e5.value]}.`);
  if (!changes.length) return alert('Tidak ada perubahan untuk disimpan.');
  const previous = { due: cur.due, upd: cur.upd, upds: cur.upds, status: cur.status, history: [...(cur.history || [])] };
  cur.due = e3.value; cur.status = e5.value;
  cur.upds = draftUpdatePhotos.slice();
  delete cur.upd;
  cur.history = [...(cur.history || []), { by: me().nama, at: new Date().toISOString(), change: changes.join(' ') }];
  if (!TMC.save()) {
    Object.assign(cur, previous);
    return;
  }
  document.getElementById('dg').close(); draftUpdatePhotos = []; TMC.redo();
}
function verifyFinding(id) {
  const record = TMC.get().find(row => row.t.id === id);
  if (!record || record.t.status !== 'selesai' || !canVerifyFinding(me(), record, TMC.data)) return alert('Akses ditolak');
  const previousStatus = record.t.status, previousHistory = [...(record.t.history || [])];
  record.t.status = 'terverifikasi';
  record.t.history = [...previousHistory, { by: me().nama, at: new Date().toISOString(), change: 'Status: Selesai → Terverifikasi.' }];
  if (!TMC.save()) { record.t.status = previousStatus; record.t.history = previousHistory; return }
  TMC.redo();
}
function viewFindingHistory(id) {
  const record = TMC.get().find(row => row.t.id === id);
  if (!record || !canViewData(me(), record.x, TMC.moduleId || 'patrol5r', TMC.data)) return alert('Akses ditolak');
  const dg = document.getElementById('dg') || (() => { document.body.insertAdjacentHTML('beforeend', '<dialog id="dg"></dialog>'); return document.getElementById('dg') })();
  const history = record.t.history || [];
  dg.innerHTML = `<h3>Riwayat Temuan</h3><div class="tw"><table><tr><th>Waktu</th><th>Pengguna</th><th>Perubahan</th></tr>${history.map(findingHistoryRow).join('') || '<tr><td colspan="3">Belum ada riwayat.</td></tr>'}</table></div><div style="margin-top:12px;text-align:right"><button class="btn g" onclick="dg.close()">Tutup</button></div>`;
  dg.showModal();
}
