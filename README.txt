SHE New Armada - versi tampilan baru
Jalankan: buka index.html (atau pakai Live Server di VS Code).
Login demo:
Admin 100001 / admin123
Petugas SHE 200001 / user123
Petugas APAR 300001 / apar123
Supervisor PPC 400001 / ppc123
PIC Area IT 500001 / it123
Data aplikasi disimpan melalui js/storage.js agar mudah diganti ke API.
Autentikasi berada di js/auth.js; password demo disimpan sebagai SHA-256, sesi memakai sessionStorage, dan hak akses modul/data berada di js/permissions.js.
Atur akun dengan username dan peran majemuk melalui halaman Manajemen User. Scope APAR diatur untuk Petugas SHE, scope Patrol menentukan area yang dapat diakses dan dipatroli oleh Supervisor, sedangkan scope PIC mengikuti penugasan area.
Tab Area pada Manajemen User telah dihapus. Penugasan PIC diatur terpisah pada tab PIC Area di setiap modul; pilih grup area berdasarkan departemen untuk mengatur PIC per area.
Form input Patrol 5R menggunakan kolom standar Departemen, Bagian, Tanggal, dan Tim yang wajib diisi. Tab Kolom Input sudah dihapus; tab Kelola Form tetap digunakan untuk mengatur pertanyaan penilaian. Nilai kolom tambahan dari riwayat lama tetap dipertahankan dan ditampilkan.
Halaman Patrol 5R menyesuaikan header, navigasi, formulir, dan tabel untuk layar ponsel; navigasi dan tabel lebar dapat digeser secara horizontal.
Foto temuan mendukung multi-upload; tiap gambar dibatasi 5 MB dan diproses sebelum disimpan.
Inspeksi APAR dilakukan setiap bulan untuk semua APAR aktif yang belum diperiksa pada bulan tersebut, termasuk yang belum expired. APAR expired tetap muncul sampai direfill dan diinspeksi ulang; tanggal inspeksi/refill dan tanggal kadaluarsa baru dicatat pada inspeksi. Perubahan tanggal kadaluarsa dan area memperbarui data utama APAR, sementara riwayat inspeksi menyimpan tanggal kadaluarsa saat pemeriksaan.
Data APAR mencakup nomor, area, bagian pemilik, tanggal kadaluarsa, latitude, dan longitude. Form inspeksi dapat memperbarui tanggal dan lokasi, serta memperingatkan bila tanggal kadaluarsa berubah.
Peta APAR memakai Leaflet dan peta dasar Esri World Street Map; APAR perlu koordinat agar penanda lokasi muncul. Ubin peta dan geolokasi memerlukan koneksi internet, dan geolokasi juga memerlukan izin browser.
Admin dan Petugas APAR dapat mengelola APAR/inspeksi. Petugas SHE dapat melihat APAR sesuai scope; Supervisor tidak memiliki akses ke modul APAR. Akses ke modul inspeksi tambahan diatur per pengguna pada Manajemen User. Admin memiliki akses ke semua modul; Petugas SHE dapat menginput inspeksi pada modul tambahan yang ditugaskan serta Patrol 5R. Supervisor hanya dapat melihat modul tambahan yang ditugaskan sesuai scope area, dan dapat menginput Patrol 5R pada area scope-nya. Akun lama mempertahankan akses ke modul tambahan yang sudah ada; modul yang dibuat kemudian harus ditugaskan lewat Manajemen User. PIC melihat riwayat dan memperbarui temuan hanya pada area yang ditugaskan kepadanya untuk modul tersebut. PIC Patrol 5R lama dipindahkan otomatis ke penugasan modul Patrol 5R saat data dimigrasikan.
