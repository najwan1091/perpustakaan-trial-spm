# Perpustakaan Trial SPM — Reka Bentuk

Tarikh: 27 Disember 2026
Status: Draf untuk kelulusan

## 1. Maksud dan sebab

Pemilik mempunyai folder Google Drive awam **“TRIAL SPM 📜”** yang mengandungi kertas percubaan SPM. Folder itu kini hanya boleh diterokai melalui antara muka Google Drive. Tujuannya ialah satu laman web yang terasa seperti perpustakaan sendiri: pelajar masuk, mencari dan menyelak subfolder, kemudian membaca fail terus di dalam laman — tanpa dibawa ke halaman Google Drive.

Pemilik memilih **Google Drive sebagai storan, laman web sebagai muka depan**. Fail kekal dalam Drive; laman hanya memaparkan senarai dan pembaca fail. Setiap fail mesti ada butang **Muat turun**.

## 2. Matlamat

- Pelajar boleh melayari semua folder dan fail awam dalam folder Drive tersebut melalui laman web.
- Menekan fail membuka pembaca **di dalam laman yang sama** (modal skrin penuh), bukan tab atau halaman Drive.
- Setiap fail mempunyai butang **Muat turun** yang berfungsi.
- Pelajar boleh mencari fail merentas semua tahun/subjek/negeri dengan pantas.
- Nampak dan terasa seperti satu laman yang tersusun, mesra telefon, dan konsisten dalam Bahasa Melayu.
- Senarai fail dikemas kini secara berjadual melalui GitHub Actions tanpa pemilik perlu menyunting laman.
- Laman ialah fail statik biasa: tiada pangkalan data, tiada akaun, tiada kunci API, tiada kos pelayan.

## 3. Bukan matlamat

- Memuat naik, memadam atau menyunting fail dari laman.
- Log masuk, akaun pelajar, atau kawalan akses baru. Fail memang sudah boleh dilihat orang awam melalui pautan Drive.
- Menyalin fail keluar dari Drive atau menghoskan fail sendiri.
- Aplikasi mudah alih asli, notifikasi, komen, atau papan pendapat.
- Menjanjikan laman berfungsi luar talian untuk fail (fail datang dari Drive).
- Menyiapkan pendaftaran repositori GitHub/Pages bagi pihak pemilik; itu langkah pemilik dengan credential sendiri.

## 4. Kekangan dan penemuan

- Folder akar: `1T5poi06UB8ujgtodK41F7QsgfD5EaSrm`. Boleh dibaca tanpa log masuk.
- Hasil scan penuh (27 Dis 2026): **1,628 folder** (termasuk akar) dan **3,189 fail**; 4 aras folder di bawah akar.
- Jenis fail: 3,137 PDF, 48 MP3, 1 M4A, 1 JPEG, 2 PPTX. Tiada fail jenis lain buat masa ini, tetapi kod mesti mengendalikan jenis tidak diketahui.
- 12 koleksi peringkat atas: `2021`–`2026`, `AMALI SAINS`, `BI KERTAS 3 & 4`, `BM KERTAS 3 & 4`, `FIZIK BY TOPIC`, `KIMIA BY TOPIC`, `SUBJEK AGAMA SPM`.
- `2022`, `2023` dan `FIZIK BY TOPIC` kosong kepada orang awam melalui paparan folder tertanam; ia mesti dipaparkan dengan keadaan kosong yang jelas, bukan disembunyikan.
- Ada nama fail dengan aksara Arab, tanda baca, dan nama yang sama dalam folder berbeza. ID fail unik; nama bukan kunci.
- Nama folder/fail datang daripada data luar dan mesti dianggap tidak dipercayai: sentiasa dipaparkan sebagai teks, bukan HTML.
- Tiada saiz fail dalam senarai folder tertanam; saiz tidak akan dipaparkan.
- Pautan muat turun langsung `https://drive.usercontent.google.com/download?id=<ID>&export=download` menyokong CORS (`Access-Control-Allow-Origin: *`) dan `Range` (disahkan pada 30 PDF rawak, 0.04–32.6 MB; kesemuanya menjawab `206`), jadi PDF.js boleh membaca fail terus dari pelayar walaupun `Content-Type` ialah `application/octet-stream`. Google boleh menyisipkan halaman pengesahan untuk sesetengah fail besar; pelayar mesti mempunyai pelan sandaran.
- Laman akan dihoskan di GitHub Pages. Senarai folder diambil dengan membaca halaman `drive.google.com/embeddedfolderview?id=<ID>#list`; ini bukan API rasmi dan boleh berubah. Kegagalan sync tidak boleh merosakkan manifest terakhir yang baik.
- Persekitaran pembinaan: Python 3 (pustaka standard) dan pelayar Chromium tersedia; `node`/`npm` tiada dalam persekitaran semasa. Laman tidak boleh memerlukan langkah build Node.

## 5. Pendekatan yang dipertimbangkan

1. **Drive sebagai storan, web sebagai muka depan (DIPILIH).** Laman statik membaca manifest yang dijana daripada folder Drive; fail dibaca terus dari pautan muat turun Drive melalui pembaca dalam halaman. Murah, laju, tiada pelayan, dan fail yang sama kekal di Drive.
2. **Pelayan sendiri menarik fail dari Drive.** Pelayan menyembunyikan pautan Drive dan boleh memberi URL sendiri. Ditolak: menambah kos, kerumitan operasi dan satu titik kegagalan, tanpa faedah yang diminta.
3. **Salin semua fail ke hosting sendiri.** Paling “dimiliki” tetapi memerlukan storan besar, hak menyalin dan penyelenggaraan kandungan. Ditolak oleh pemilik.

Untuk kemas kini senarai, tiga cara dipertimbangkan: jalankan `sync.py` secara manual, jadual GitHub Actions, atau Google Drive API secara langsung di pelayar. Pemilik memilih **jadual GitHub Actions**: pemilik hanya menambah fail dalam Drive, dan laman mengemas kini sendiri.

## 6. Reka bentuk

### 6.1 Struktur projek

```
perpustakaan-trial-spm/
  index.html
  css/style.css
  js/                  # modul ES: app, router, carian, paparan folder, pembaca fail
  vendor/pdfjs/        # PDF.js dan worker, disimpan tempatan
  data/library.json    # manifest dijana oleh sync.py dan di-commit
  scripts/sync.py      # penjana manifest (stdlib Python)
  tests/               # ujian Python (sync, manifest, e2e pelayar)
  .github/workflows/
    sync.yml           # jadual + manual: kemas kini manifest dan commit
    deploy.yml         # hantar laman statik ke GitHub Pages
  README.md
  docs/superpowers/specs/...
```

Tiada langkah build dan tiada rangka kerja JavaScript. Laman dibuka melalui pelayan statik (`python3 -m http.server`) atau GitHub Pages.

### 6.2 Manifest `data/library.json`

Satu fail JSON padat yang mengandungi:

- `generatedAt`, `rootId`, `rootName`.
- `folders`: objek berkunci ID folder; setiap satu ada `id`, `name`, `parentId` (null untuk akar), senarai `children` tersusun (rujukan `{type: "folder"|"file", id}`), serta kiraan rekursif `folderCount` dan `fileCount`.
- `files`: objek berkunci ID fail; setiap satu ada `id`, `name`, `folderId`, `mime`, dan `kind` salah satu daripada `pdf`, `audio`, `image`, `slides`, `other`.

Peraturan:

- ID digunakan untuk laluan dan rujukan; nama boleh bertindih.
- Folder dan fail disusun semula secara semula jadi: tahun berangka dahulu (2021, 2022, …), kemudian nama lain mengikut abjad tanpa mengira huruf besar/kecil. Fail di dalam folder selepas subfolder.
- Folder kosong dikekalkan dalam manifest.
- Tiada saiz fail, tiada pautan penuh, tiada data peribadi.
- Saiz sasaran: di bawah ~1 MB sebelum mampatan (manifest crawl mentah 2.6 MB; format padat ini lebih kecil).

### 6.3 Penjana `scripts/sync.py`

- Hanya pustaka standard Python 3.
- ID folder akar dalam satu pemalar di atas fail (atau argumen `--root`), senang ditukar.
- Mengambil setiap folder secara rekursif dengan 6–8 pekerja serentak, had masa 30 saat, dan cubaan semula dengan jeda bertambah.
- Menghuraikan tajuk folder/fail, ID, dan MIME daripada halaman folder tertanam; mengesan folder melalui pautan `/drive/folders/` atau ikon folder.
- Menyimpan `data/library.json` secara atomik hanya jika keseluruhan crawl berjaya. Jika ada folder gagal selepas cubaan semula, manifest lama dikekalkan dan skrip keluar dengan kod bukan sifar.
- Mencetak ringkasan (bilangan folder, fail, masa) dan membandingkan dengan manifest lama untuk menunjukkan apa yang berubah.
- Mempunyai kawalan kitaran melalui set ID yang telah dilawati.
- Mengendalikan folder kosong dan halaman yang tidak mengandungi entri dengan selamat.

### 6.4 Kemas kini berjadual (GitHub Actions)

- `sync.yml`: berjalan setiap 6 jam dan boleh dicetuskan manual (`workflow_dispatch`). Menjalankan `python3 scripts/sync.py`; jika `data/library.json` berubah, commit dengan mesej `chore: sync senarai fail Drive` dan push ke cawangan utama. Menggunakan `GITHUB_TOKEN` dengan kebenaran `contents: write`; tiada rahsia tambahan.
- `deploy.yml`: pada push ke cawangan utama, manual, dan selepas workflow `Sync senarai fail Drive` selesai dengan jayanya (`workflow_run`), memaparkan laman statik melalui GitHub Pages (artifak + `actions/deploy-pages`). `workflow_run` diperlukan kerana commit yang dibuat dengan `GITHUB_TOKEN` tidak mencetuskan workflow `push` baharu.
- README menerangkan: cipta repo, letak fail, aktifkan Pages dengan sumber **GitHub Actions**, dan jalankan workflow sync sekali secara manual. Jika cawangan utama bukan `main`, laraskan workflow.
- Jika Actions tidak dapat mencapai Google atau markup berubah, workflow gagal kelihatan dan laman kekal menggunakan manifest terakhir yang baik.

### 6.5 Pengalaman pengguna

Semua teks antara muka dalam Bahasa Melayu. Nama folder dan fail dikekalkan seperti asal.

**Laman utama**

```
┌────────────────────────────────────────────────┐
│ 📖 Perpustakaan Trial SPM       [ Cari fail… ] │
├────────────────────────────────────────────────┤
│  Kertas percubaan SPM, terus dalam satu tempat. │
│  [ Cari subjek, tahun, negeri atau nama fail  ] │
│  12 koleksi · 1,627 subfolder · 3,189 fail     │
│                                                │
│  Pilih tahun                                   │
│  [2021 · 25] [2022 · 0] [2023 · 0] [2024 · 874]│
│  [2025 · 1,177] [2026 · 389]                   │
│                                                │
│  Koleksi lain                                 │
│  [AMALI SAINS] [BI KERTAS 3 & 4] [BM …] …      │
└────────────────────────────────────────────────┘
```

- Gaya: bersih dan tenang seperti perpustakaan/nota kajian — latar krim hangat, dakwat hijau tua, aksen amber; kad putih bergaris halus, sudut lembut, bayang minimum. Sistem fon tempatan; tiada fon web luaran.
- Kad koleksi menunjukkan ikon folder, nama, dan kiraan subfolder/fail.
- Pilihan tahun diutamakan sebagai kad/serpihan berasingan; koleksi lain dalam grid kad.
- Pengepala kekal mengandungi jenama dan pencarian; di telefon, ruang carian penuh muncul di bawah hero.

**Halaman folder**

```
Utama / 2025 / BAHASA INGGERIS / SBP
BAHASA INGGERIS › SBP
15 subfolder · 3 fail

[ JOHOR ] [ KEDAH ] [ KELANTAN ] …

Fail
[PDF]   BI P2 SBP-2025.pdf                   ›
```

- Breadcrumb menunjukkan laluan penuh dan setiap aras boleh ditekan.
- Subfolder sebagai kad grid; fail sebagai senarai baris dengan ikon jenis, nama (membalut, bukan terpotong kekal), dan petunjuk jenis. Seluruh baris/kad boleh ditekan dengan papan kekunci.
- Folder kosong memaparkan: “Folder ini kosong atau failnya belum dikongsi secara awam.”
- Kiraan yang dipaparkan ialah kiraan rekursif; halaman folder boleh mempunyai ratusan item tanpa jeda ketara.

**Pencarian**

- Medan carian di pengepala dan hero. Menaip menunjukkan halaman keputusan (hash route) dengan keputusan serta-merta (debounce ringan).
- Padanan tanpa mengira huruf besar/kecil merentas nama fail/folder dan laluan penuh; semua perkataan yang ditaip mesti sepadan. Contoh: `kimia 2025 kedah skema`.
- Folder yang sepadan dipaparkan dahulu (jika ada), kemudian fail. Setiap keputusan menunjukkan laluan dan jenis; menekan folder membuka folder, menekan fail membuka pembaca.
- Penapis jenis: Semua, PDF, Audio, Gambar, Lain-lain. Had 40 keputusan dengan butang “Tunjuk lebih banyak”.
- Keadaan kosong: “Tiada fail sepadan. Cuba nama subjek, tahun atau negeri.”
- Pencarian berjalan sepenuhnya dalam pelayar daripada manifest; tiada permintaan rangkaian tambahan.

**Pembaca fail (modal skrin penuh)**

```
┌────────────────────────────────────────────────┐
│ ✕  BI P2 SBP-2025.pdf           [⬇ Muat turun] │
│    Utama / 2025 / BAHASA INGGERIS / SBP          │
├────────────────────────────────────────────────┤
│  ‹  1 / 12  ›      −  100%  +                  │
│  ┌──────────────────────────────────────────┐  │
│  │               halaman PDF                │  │
│  └──────────────────────────────────────────┘  │
└────────────────────────────────────────────────┘
```

- Dibuka sebagai lapisan (overlay) di atas halaman folder semasa; tiada navigasi ke domain Google Drive. Hash URL dikemas kini (`#/fail/<fileId>`) supaya pautan boleh dikongsi dan butang Back menutup pembaca. Membuka `#/fail/<fileId>` terus memaparkan folder induk di belakang dan pembaca di atas.
- Butang **Muat turun** sentiasa kelihatan dalam bar pembaca dan untuk setiap fail yang boleh dimuat turun.
- `Esc` atau butang tutup menutup pembaca; fokus dipulangkan ke fail yang dibuka; fokus terperangkap dalam modal; kandungan belakang tidak boleh diskrol.
- **PDF:** PDF.js tempatan (dimuat malas hanya apabila pembaca PDF pertama dibuka). Paparan berterusan dengan halaman diskrol; halaman dilukis malas apabila hampir masuk skrin. Alat: halaman sebelum/selepas, “Halaman X / Y”, zum −/+ dan “Muat lebar”. Papan kekunci: anak panah kiri/kanan untuk halaman, `+`/`−` untuk zum. Memuat naik menunjukkan petunjuk kemajuan; jika gagal, tunjuk mesej dan cuba bingkai pratonton tertanam Drive (`/preview`) sebagai sandaran, dengan butang Muat turun kekal.
- **Audio (MP3/M4A):** pemain audio HTML5 asli yang digayakan, tajuk fail, butang Muat turun.
- **Gambar:** lightbox dengan gambar dimuatkan penuh dan butang Muat turun; jika gagal dimuatkan, tunjuk mesej.
- **Pembentangan (PPTX) dan dokumen Google:** bingkai pratonton tertanam Drive (`/preview`) di dalam modal; jika tidak dapat dipaparkan, tunjuk mesej dan butang Muat turun.
- **Jenis lain:** paparan “Pratonton tidak tersedia untuk fail ini” dengan butang Muat turun yang besar.
- Pautan fail: `https://drive.usercontent.google.com/download?id=<ID>&export=download` untuk pembaca dan muat turun. Pautan dibuka melalui `fetch` (PDF.js) atau elemen media.

**Butang Muat turun**

- Setiap fail dalam senarai folder juga mempunyai tindakan muat turun yang boleh dicapai (butang ikon di hujung baris, label untuk pembaca skrin) di samping menekan baris untuk membuka pratonton.
- Muat turun ialah **pautan terus Drive yang dibuka dalam tab baharu** (`target="_blank"`, `rel="noopener"`), dicetuskan oleh JavaScript daripada gerakan pengguna. Untuk fail biasa, pelayar memuat turun fail dengan nama asal dan tab baharu tertutup sendiri; halaman perpustakaan tidak pernah diganti. Untuk fail yang memerlukan halaman pengesahan Google, halaman itu muncul di tab baharu, bukan di dalam aplikasi.
- Tiada muat turun melalui blob dan tiada janji toast untuk kegagalan muat turun yang tidak dapat dikesan oleh pelayar. Ini mengelakkan penggunaan memori besar pada telefon dan memastikan aplikasi tidak pernah berpindah ke halaman Drive. Jika tab baharu disekat, tunjuk toast dengan pautan terus yang boleh ditekan.

### 6.6 Laluan dan keadaan

- Hash routing supaya sesuai untuk hosting statik: `#/` (utama), `#/folder/<folderId>`, `#/fail/<fileId>`, `#/cari/<kata kunci>`.
- Memuatkan semula mana-mana URL membuka keadaan yang sama. ID tidak dijumpai memaparkan mesej “Folder/fail tidak dijumpai” dengan pautan pulang ke utama.
- Butang Back pelayar berfungsi seperti yang dijangka (folder → folder induk → utama; pembaca ditutup dahulu).

### 6.7 Kebolehcapaian dan responsif

- Reka bentuk mobile-first; diuji pada lebar 360 px, 768 px dan 1280 px. Tiada skrol mendatar.
- Sasaran sentuh sekurang-kurangnya 44 px; kontras teks sekurang-kurangnya 4.5:1; cincin fokus jelas; `prefers-reduced-motion` dihormati.
- Struktur semantik: `header`, `nav` breadcrumb, `main`, tajuk yang betul, `button` untuk tindakan dan `a` untuk pautan. Label `aria` untuk butang ikon dan modal (`role="dialog"`, `aria-modal="true"`).
- Nama fail panjang dibalut dengan `overflow-wrap: anywhere`; aksara Arab dipaparkan dengan betul tanpa memecahkan susun atur.

### 6.8 Prestasi dan privasi

- Muatan awal hanya: HTML, CSS, JS aplikasi, dan manifest (diunder ~150 KB). PDF.js dan fail media hanya dimuatkan apabila diperlukan.
- Tiada analitik, iklan, kuki, atau panggilan pihak ketiga selain Google Drive untuk kandungan fail.
- Tiada kunci API atau rahsia dalam repositori.
- Laman tidak mengubah kebenaran fail; ia hanya menggunakan pautan awam sedia ada.

## 7. Ujian dan pengesahan

- **Ujian unit Python (`unittest`)** untuk `sync.py`: penghuraian entri folder/fail (termasuk tajuk HTML-escape, aksara Arab, nama bertindih), crawl bersarang dengan pengambil palsu, folder kosong, kawalan kitaran, susunan semula jadi, penulisan atomik, dan manifest lama dikekalkan apabila ralat.
- **Ujian integriti manifest:** `data/library.json` sah, semua rujukan anak wujud, tiada kitaran, akar betul, kiraan konsisten.
- **Ujian pelayar (Playwright + Chromium, viewport telefon dan desktop):** utama memaparkan koleksi dan statistik; navigasi folder dan breadcrumb; folder kosong; carian dan penapis; membuka PDF sebenar dan memastikan kanvas dilukis serta butang Muat turun mempunyai `href` dan `target="_blank"` yang betul; audio dan gambar memaparkan elemen yang betul; PPTX memaparkan bingkai; butang tutup, Esc, Back dan deep link; tiada navigasi ke `drive.google.com/drive/` berlaku semasa membuka fail atau menekan Muat turun.
- **Ujian rangkaian sebenar:** jalankan `sync.py` terhadap folder sebenar dan sahkan manifest mengandungi 12 koleksi serta jumlah fail yang munasabah; buka sekurang-kurangnya seorang wakil PDF, audio, gambar dan PPTX.
- **Semakan manual:** 360 px dan desktop, papan kekunci, kontras, dan kelajuan muatan awal.
- Kriteria siap: semua ujian di atas lulus, tiada ralat konsol pada aliran utama, dan README menerangkan dengan jelas cara deploy serta kemas kini.

## 8. Apa yang ditinggalkan kepada pembina

- Nilai reka bentuk tepat (warna, jarak, saiz fon), komponen ikon SVG, dan butiran susun atur.
- Versi PDF.js tempatan yang serasi dengan pelayar sasaran dan cara memuatkannya secara malas.
- Bentuk tepat skema manifest dan nama modul JS, asalkan keperluan di §6.2 dan tingkah laku di §6.5 dipenuhi.
- Strategi ujian pelayar yang berfungsi dalam persekitaran tanpa Node (contohnya menyediakan binari Node untuk Playwright atau alat setara).
- Butiran README dan langkah deployment GitHub Pages.
