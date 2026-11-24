// ===== Komponen bersama: filter, form input (skala + temuan), tab Temuan =====
const today = () => new Date().toISOString().slice(0, 10);
const ML = m => new Date(m + '-01').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
const od = t => t.status === 'open' && t.due && t.due < today();
const odDays = t => Math.floor((new Date(today()) - new Date(t.due)) / 864e5);
const deptOpts = (sel, ph) => (ph != null ? `<option value="">${ph}</option>` : '') + DEPTS.map(d => `<option ${d === sel ? 'selected' : ''}>${d}</option>`).join('');
const bagOpts = (d, sel, ph) => (ph != null ? `<option value="">${ph}</option>` : '') + AREAS.filter(a => !d || a.d === d).map(a => `<option value="${a.id}" ${a.id === sel ? 'selected' : ''}>${a.b}${d ? '' : ' · ' + a.d}</option>`).join('');
const fmatch = (f, x) => (!f.from || x.date >= f.from) && (!f.to || x.date <= f.to) && (!f.dept || AR(x.bag).d === f.dept) && (!f.bag || x.bag === f.bag);
// kartu filter: f=objek state, n=nama variabelnya, cb=kode rerender
function fbar(f, n, cb, o = {}) {
  const z = {}; Object.keys(f).forEach(k => z[k] = '');
  return `<div class="card"><div class="grid g4">${o.dates ? `<div><label>Dari tanggal</label><input type="date" value="${f.from || ''}" onchange="${n}.from=this.value;${cb}"></div><div><label>Sampai tanggal</label><input type="date" value="${f.to || ''}" onchange="${n}.to=this.value;${cb}"></div>` : ''}<div><label>Departemen</label><select onchange="${n}.dept=this.value;${n}.bag='';${cb}">${deptOpts(f.dept, 'Semua departemen')}</select></div><div><label>Bagian</label><select onchange="${n}.bag=this.value;${cb}">${bagOpts(f.dept, f.bag, 'Semua bagian')}</select></div>${o.extra || ''}</div><div style="margin-top:12px"><button class="btn g s" onclick="Object.assign(${n},${JSON.stringify(z).replace(/"/g, '&quot;')});${cb}">Reset filter</button></div></div>`
}
// ---- form input: skala di kanan pertanyaan + tombol temuan (halaman mendefinisikan: dr, lowFn, grpOf, qText, sum)
const SCL = ['Sangat Kurang', 'Kurang', 'Cukup', 'Bagus', 'Sangat Bagus'];
function qrow(id, lb, txt, st) {
  const cur = dr.sc[id];
  const o = st === 'ng' ? [['G', 'Good', 'sg'], ['NG', 'Not Good', 'sn']].map(([v, l, c]) => `<label><input type="radio" name="${id}" ${cur === v ? 'checked' : ''} onchange="setSc('${id}','${v}')"><span class="${c} wd">${l}</span></label>`).join('') : [1, 2, 3, 4, 5].map(n => `<label title="${SCL[n - 1]}"><input type="radio" name="${id}" ${cur === n ? 'checked' : ''} onchange="setSc('${id}',${n})"><span class="s${n}">${n}</span></label>`).join('');
  return `<div class="q"><div class="qr"><p><b>${lb}</b> ${txt}</p><div class="scale">${o}</div><button class="btn g s" onclick="addTm('${id}')">📷 Temuan</button></div><div id="tm_${id}"></div></div>`
}
function setSc(id, val) { dr.sc[id] = val; if (lowFn(val) && !dr.tm.some(t => t.q === id)) addTm(id); else tmq(id); sum() }
function addTm(id) { dr.tm.push({ id: uid(), q: id, r: grpOf(id), ket: '', perb: '', pic: '', due: '', foto: null }); tmq(id) }
const tf = (id, k, val) => { dr.tm.find(t => t.id === id)[k] = val };
function rmTm(id) { const t = dr.tm.find(z => z.id === id); dr.tm = dr.tm.filter(z => z.id !== id); tmq(t.q) }
async function tp(id, el) { if (!el.files[0]) return; const t = dr.tm.find(z => z.id === id); t.foto = await readPhoto(el.files[0]); tmq(t.q) }
function tmq(id) {
  const e = document.getElementById('tm_' + id); if (!e) return; const need = lowFn(dr.sc[id]);
  e.innerHTML = dr.tm.filter(t => t.q === id).map(t => `<div class="find"><div class="tmg"><div><small>Foto temuan${need ? ' (wajib)' : ''}</small><input type="file" accept="image/*" capture="environment" onchange="tp('${t.id}',this)">${t.foto ? `<img class="thumb" src="${t.foto}" style="margin-top:6px">` : ''}</div><div><small>Keterangan temuan (wajib)</small><input placeholder="Temuannya apa? mis. APAR tertutup pintu" value="${esc(t.ket)}" oninput="tf('${t.id}','ket',this.value)"></div><input placeholder="Rencana perbaikan" value="${esc(t.perb)}" oninput="tf('${t.id}','perb',this.value)"><input placeholder="PIC" value="${esc(t.pic)}" oninput="tf('${t.id}','pic',this.value)"><input type="date" value="${t.due}" onchange="tf('${t.id}','due',this.value)"><button class="btn r s" onclick="rmTm('${t.id}')">×</button></div></div>`).join('')
}
// validasi: nilai rendah wajib temuan berfoto. return pesan error / null
function chkTm(ids, txt) {
  for (const id of ids) if (lowFn(dr.sc[id])) {
    const L = dr.tm.filter(t => t.q === id); if (!L.length) return 'Nilai rendah wajib ada temuan (foto + keterangan):\n' + txt(id);
    if (L.some(t => !t.foto)) return 'Foto temuan wajib diisi untuk butir:\n' + txt(id); if (L.some(t => !(t.ket || '').trim())) return 'Keterangan temuan wajib diisi (tulis temuannya apa) untuk butir:\n' + txt(id)
  }
  if (dr.tm.some(t => !t.foto)) return 'Setiap temuan wajib disertai foto.'; return dr.tm.some(t => !(t.ket || '').trim()) ? 'Setiap temuan wajib disertai keterangan temuan.' : null
}
const packTm = () => dr.tm.map(t => ({ id: t.id, r: t.r, q: qText(t.q), ket: t.ket, perb: t.perb, pic: t.pic, due: t.due, foto: t.foto, status: 'open', upd: null }));
// ---- tab Temuan (dipakai Patrol 5R & modul lain). c:{el,get:()=>[{x,t}],grp,save,redo}
let tfl = { dept: '', bag: '', m: '', st: '' }, TMC = null, cur = null;
function temuanTab(c) {
  TMC = c; const all = c.get(), ms = [...new Set(all.map(r => r.x.date.slice(0, 7)))].sort(), nOd = all.filter(r => od(r.t)).length;
  const R = all.filter(({ x, t }) => (!tfl.dept || AR(x.bag).d === tfl.dept) && (!tfl.bag || x.bag === tfl.bag) && (!tfl.m || x.date.slice(0, 7) === tfl.m) && (!tfl.st || (tfl.st === 'overdue' ? od(t) : t.status === tfl.st))).sort((a, b) => b.x.date.localeCompare(a.x.date));
  const ex = `<div><label>Periode</label><select onchange="tfl.m=this.value;TMC.redo()"><option value="">Semua periode</option>${ms.map(m => `<option value="${m}" ${m === tfl.m ? 'selected' : ''}>${ML(m)}</option>`).join('')}</select></div><div><label>Status</label><select onchange="tfl.st=this.value;TMC.redo()">${[['', 'Semua status'], ['open', 'Open'], ['overdue', '⚠ Overdue'], ['closed', 'Closed']].map(([v, l]) => `<option value="${v}" ${v === tfl.st ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
  c.el.innerHTML = (nOd ? `<div class="alertbar">⚠ <b>${nOd}</b> temuan masih open dan melewati due date <button class="btn s r" onclick="tfl.st='overdue';TMC.redo()">Tampilkan</button></div>` : '') + fbar(tfl, 'tfl', 'TMC.redo()', { extra: ex }) +
    `<div class="card tw"><table><tr><th>Dept</th><th>Bagian</th><th>Temuan (foto)</th><th>Keterangan</th><th>Perbaikan</th><th>${c.grp}</th><th>PIC</th><th>Due date</th><th>Update (foto)</th><th>Status</th><th></th></tr>${R.map(({ x, t }) => `<tr class="${od(t) ? 'odr' : ''}"><td>${AR(x.bag).d}</td><td>${AR(x.bag).b}<br><small style="color:var(--mut)">${x.date}</small></td><td><img class="thumb" src="${t.foto}" onclick="bigPhoto(this.src)"></td><td>${t.ket ? esc(t.ket) : '-'}</td><td>${esc(t.perb)}</td><td><span class="chip chipw">${esc(t.r)}</span></td><td>${esc(t.pic)}</td><td class="${od(t) ? 'late' : ''}">${t.due || '-'}${od(t) ? `<br><span class="pill open">OVERDUE ${odDays(t)} hari</span>` : ''}</td><td>${t.upd ? `<img class="thumb" src="${t.upd}" onclick="bigPhoto(this.src)">` : '-'}</td><td><span class="pill ${t.status}">${t.status}</span></td><td><button class="btn g s" onclick="ed('${t.id}')">Update</button></td></tr>`).join('') || '<tr><td colspan=11>Belum ada temuan</td></tr>'}</table></div>`
}
function ed(id) {
  const t = TMC.get().find(r => r.t.id === id).t; cur = t; let dg = document.getElementById('dg'); if (!dg) { document.body.insertAdjacentHTML('beforeend', '<dialog id="dg"></dialog>'); dg = document.getElementById('dg') }
  dg.innerHTML = `<h3 style="margin-top:0">Update temuan</h3><label>Rencana perbaikan</label><input id="e1" value="${esc(t.perb)}"><label>PIC</label><input id="e2" value="${esc(t.pic)}"><label>Due date</label><input type="date" id="e3" value="${t.due || ''}"><label>Foto update (sesudah perbaikan)</label><input type="file" accept="image/*" capture="environment" onchange="epk(this)"><img id="e4" class="thumb" style="margin-top:6px;${t.upd ? '' : 'display:none'}" src="${t.upd || ''}"><label>Status</label><select id="e5"><option ${t.status === 'open' ? 'selected' : ''}>open</option><option ${t.status === 'closed' ? 'selected' : ''}>closed</option></select><div style="margin-top:16px;display:flex;gap:8px;justify-content:flex-end"><button class="btn g" onclick="dg.close()">Batal</button><button class="btn" onclick="es()">Simpan</button></div>`; dg.showModal()
}
async function epk(el) { if (el.files[0]) { cur.upd = await readPhoto(el.files[0]); e4.src = cur.upd; e4.style.display = 'block' } }
function es() { if (e5.value === 'closed' && !cur.upd) return alert('Untuk close temuan, foto update wajib diisi.'); cur.perb = e1.value; cur.pic = e2.value; cur.due = e3.value; cur.status = e5.value; TMC.save(); dg.close(); TMC.redo() }
