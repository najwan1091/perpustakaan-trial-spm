# Perpustakaan Trial SPM

Laman statik Bahasa Melayu untuk menyemak imbas, membaca dan memuat turun koleksi kertas trial SPM daripada folder Google Drive awam perpustakaan (folder akar `1-3fl7ycsblMvB6URHumuP0WQu-jnNvBU`). Fail kekal di Google Drive; laman ini hanya memaparkan senarai dan menyediakan pembaca dalam halaman.

## Muat turun APK

Muat turun aplikasi Android (APK) terus dari GitHub Release:

**[Muat turun Trial-SPM.apk (v1.0)](https://github.com/najwan1091/perpustakaan-trial-spm/releases/download/v1.0/Trial-SPM.apk)**

Pakej Android: `io.github.najwan1091.trialspm`

## Ciri

- Paparan utama menyenaraikan semua folder koleksi utama daripada data live Apps Script yang disimpan dalam `localStorage` (tanpa andaian nama folder), diikuti fail akar jika ada. Kandungan manifest lama tidak pernah dipaparkan sebagai data semasa; jika data live untuk folder itu belum ada, halaman memaparkan **Memuatkan…**. Bila data live tersimpan wujud, senarai dilukis serta-merta sebelum `data/library.json`, `recent` dan `popular` dimuatkan di latar belakang. Kemas kini latar belakang menampal hanya item yang berubah di tempat dan tidak menetapkan semula kedudukan skrol.
- Breadcrumb, kiraan folder/fail dan keadaan folder kosong. Kiraan folder/fail diambil daripada data live terkini termasuk subfolder yang belum dibuka; jika kiraan belum diketahui, ia dipaparkan sebagai **…** (bukan 0). Kegemaran dan Sejarah hanya dipangkas selepas respons live lengkap dan berjaya; permintaan gagal atau respons tidak lengkap tidak memadamnya.
- Carian merentas tahun, subjek, negeri dan nama fail; semua perkataan mesti sepadan, termasuk gabungan subjek + tahun + negeri.
- Penapis boleh gabung yang dijana daripada data sebenar: subjek, negeri, tahun, jenis bahan dan kategori peperiksaan (boleh digunakan tanpa kata kunci carian).
- Penapis jenis: Semua, PDF, Audio, Gambar, Lain-lain, dengan 40 keputusan setiap muatan dan butang **Tunjuk lebih banyak**.
- Susunan carian: Paling relevan, A-Z, Paling baharu (tahun menurun) atau **Paling popular** berdasarkan jumlah bacaan pusat daripada Apps Script.
- Menu bawah tetap dengan lima pilihan: **Utama, Kelas, Cari** (butang bulat di tengah), **Countdown, Kalendar**. Item aktif bergaya pill dan menyokong mod gelap tanpa menutup kandungan. **Kegemaran** dan **Sejarah** menjadi butang pintasan di pengepala bersama butang tukar mod gelap/cerah.
- Reka bentuk rata dan tenang: permukaan neutral, dakwat gelap, aksen amber terhad, tiada gradient atau bayang berat, teks jelas dalam mod cerah dan gelap.
- Halaman **Countdown** (`#/countdown`): kad memaparkan emoji, tajuk, tarikh dan baki hari. Enam acara SPM 2027 disediakan secara lalai; pengguna boleh tambah, edit dan padam countdown sendiri dengan tajuk, tarikh, emoji, warna pratetap, pemilih warna atau kod hex. Semua disimpan dalam `localStorage`.
- Halaman **Kelas Percuma** (`#/kelas`): membaca tab `Kelas` dalam Google Sheet peribadi melalui Apps Script (Sheet dan folder poster tidak didedahkan terus). Memaparkan poster, subjek, penganjur, tarikh, masa dan platform; ada penapis subjek, pilihan **Sembunyikan kelas lepas**, butang **Sertai**, **Kongsi** dan **Ingatkan saya** (templat Google Calendar). Respons terakhir dicache dalam `localStorage` untuk paparan pantas dan sandaran luar talian.
- Butang **← Kembali** pada semua halaman selain Utama; butang back telefon menggunakan sejarah pelayar dan jatuh balik ke folder induk untuk pautan terus.
- Ruang saya (disimpan dalam `localStorage` pelayar): Kegemaran, Sejarah bacaan peranti dan **Kalendar** peribadi.
- Halaman **Kalendar** (`#/kalendar`): grid bulanan Ahad–Sabtu yang padat tanpa kotak (nombor tarikh sahaja dan titik kecil pada tarikh yang mempunyai acara), muat dalam satu skrin telefon, dengan navigasi bulan, butang **Hari ini** dan butang **+** sebaris dengan nama bulan. Di bawah grid, panel hanya memaparkan tarikh dipilih dan senarai acara dengan jalur warna di kiri, masa mula–tamat pilihan, tajuk dan nota. Butang **+** membuka borang acara sebagai bottom sheet di atas menu bawah (butang **Tambah** dan **Batal** sentiasa kelihatan). Dalam borang, **Warna acara** turut mewarnakan tarikh; tajuk adalah pilihan supaya tarikh boleh diwarnakan tanpa acara, dan pilihan **Tiada warna** membuang warna. Tarikh berwarna dipaparkan dalam bulatan warna dan tarikh dipilih menggunakan gelang luar. Tekan acara untuk edit (termasuk tukar tarikh dan warna), tanda siap atau padam. Semua data disimpan dalam `localStorage` dan rekod catatan lama dimuatkan sebagai acara.
- Label **NEW** selama 7 hari untuk fail/folder yang dicipta di Google Drive (termasuk folder yang mempunyai fail/folder baharu di bawahnya), berdasarkan `createdAt` Drive dan endpoint `?action=recent` Apps Script supaya sama untuk semua pengguna. Ia dipaparkan dalam folder dan carian tanpa bergantung pada `localStorage`.
- Pembaca dalam modal tanpa meninggalkan laman:
  - PDF melalui PDF.js tempatan (halaman malas, zum, navigasi halaman dan papan kekunci).
  - Audio, gambar, pembentangan dan fail lain dengan sandaran yang sesuai.
  - Butang **Muat turun** sentiasa kelihatan; pautan terus Drive dibuka dalam tab baharu.
  - Butang **Kongsi** menggunakan Web Share API peranti dan jatuh balik kepada salinan pautan; butang **Salin pautan** menyalin URL kekal ke papan klip.
- Pautan boleh dikongsi melalui hash: `#/folder/<id>`, `#/fail/<id>`, `#/cari/<kata kunci>`.
- Mod gelap mengikut tetapan telefon secara lalai (`prefers-color-scheme`) dengan butang tukar tema di penjuru atas kanan pengepala; pilihan pengguna disimpan dalam `localStorage`.
- Open Graph dan Twitter Card lengkap dengan imej JPEG `og-image-v2.jpg` (1200×630, bawah 300 KB) serta `og:image:secure_url` untuk pratonton pautan di WhatsApp/Telegram.
- Nama folder/fail daripada manifest sentiasa dipaparkan sebagai teks, bukan HTML.
- Reka bentuk responsif dan sokongan `prefers-reduced-motion`.
- PWA: `manifest.webmanifest`, ikon 192/512/maskable, favicon, dan service worker
  yang memakai rangkaian dahulu (`network-first`) dengan sandaran di luar talian.

## Struktur projek

```text
index.html                 kerangka laman
css/style.css              gaya dan susun atur responsif
js/app.js                  laluan hash, keadaan dan delegasi peristiwa
js/router.js               penghurai dan pembentuk hash
js/library.js              muat manifest, indeks carian dan URL Drive
js/metadata.js             pengekstrakan metadata (subjek, negeri, tahun, jenis bahan, kategori)
js/search.js               normalizeText, penapis dan searchLibrary
js/storage.js              kegemaran, sejarah bacaan, kalendar, countdown dan cache Kelas (localStorage)
js/calendar.js             utiliti tarikh, grid bulanan, julat masa dan palet warna
js/countdown.js            utiliti countdown SPM: data asal 2027, warna dan baki hari
js/kelas.js                normalisasi data Kelas Percuma, tarikh, penapis dan pautan tindakan
js/recency.js              logik label NEW berdasarkan masa ciptaan Drive (7 hari)
js/insights.js             panggilan Apps Script untuk recent, popular dan rekod bacaan
js/share.js                kongsi pautan (Web Share API) dan salin pautan
js/theme.js                tema terang/gelap ikut sistem atau pilihan pengguna
js/views.js                paparan utama, folder, carian, kalendar dan ralat
js/ui.js                   helper DOM, ikon, toast dan muat turun
js/viewer.js               modal pembaca untuk semua jenis fail
js/pdf-viewer.js           pembaca PDF.js (dimuat malas)
vendor/pdfjs/              PDF.js 6.5.438 (pdf.min.mjs, worker, LICENSE)
data/library.json          manifest yang dijana oleh scripts/sync.py
apps-script.txt            kod Apps Script Web App (senarai live, createdAt, label NEW, popular dan kiraan bacaan)
manifest.webmanifest       manifest PWA (lokal, semua laluan relatif)
og-image-v2.jpg            imej Open Graph JPEG 1200×630 (<300 KB) untuk WhatsApp/Telegram
sw.js                     service worker rangkaian dahulu dengan sandaran luar talian
icons/                    ikon PWA: 192, 512, maskable 512, favicon dan apple-touch
scripts/sync.py            penyegerak manifest (pustaka standard Python)
tests/                     ujian unit, integriti manifest dan Playwright UI
.github/workflows/         sync.yml (jadual) dan deploy.yml (GitHub Pages)
docs/superpowers/          spesifikasi dan pelan pelaksanaan
```

## Pratonton tempatan

Dari akar projek:

```bash
python3 -m http.server 8080
```

Buka <http://localhost:8080>. Laman menggunakan modul ES dan `fetch`, jadi perlu dihidangkan melalui pelayan HTTP (bukan `file://`). Tiada langkah bina, npm atau CDN diperlukan.

## Kemas kini manual

```bash
python3 scripts/sync.py
```

Skrip hanya menggunakan pustaka standard Python 3. Ia membaca `drive.google.com/embeddedfolderview` secara rekursif dan menulis `data/library.json` secara atomik. Jika tiada perubahan, manifest sedia ada dikekalkan dan skrip mencetak `Tiada perubahan pada manifest.` Jika crawl gagal, manifest lama tidak ditimpa dan skrip keluar dengan kod bukan sifar.

Skrip juga menolak halaman yang tidak lagi mempunyai struktur folder yang dikenali (contohnya halaman blokir/consent yang masih memulangkan HTTP 200), folder akar yang kosong, atau manifest baharu yang kehilangan lebih separuh fail/folder berbanding manifest sedia ada. Dalam kes ini manifest lama dikekalkan dan workflow Sync gagal. Untuk reset yang benar-benar disengajakan, gunakan `--allow-reset`.

Pilihan berguna:

```bash
python3 scripts/sync.py --output /tmp/library.json --workers 4
python3 scripts/sync.py --root <ID_FOLDER_DRIVE>
python3 scripts/sync.py --allow-reset
```

Untuk menukar folder Drive utama, ubah `ROOT_FOLDER_ID` (dan `ROOT_FOLDER_NAME` jika perlu) dalam `scripts/sync.py`.

## Deploy ke GitHub Pages

1. Cipta repositori GitHub bernama `perpustakaan-trial-spm` dan push kandungan cawangan `main` ke repositori itu.
2. Buka **Settings → Pages** dan pilih **Source: GitHub Actions**.
3. Buka **Actions → Sync senarai fail Drive → Run workflow** untuk menjana manifest terkini pada `main`.
4. Selepas workflow Sync berjaya, workflow **Deploy ke GitHub Pages** akan menerbitkan laman secara automatik.

Workflow Sync berjalan setiap 1 jam pada minit ke-17 (`cron: '17 * * * *'`) dan boleh dicetuskan secara manual. Workflow menjalankan ujian `tests.test_sync` dan `tests.test_manifest` sebelum menjana manifest; jika ujian gagal, manifest tidak dijana atau dihantar. Tukar nilai `cron` dalam `.github/workflows/sync.yml` untuk jadual lain. Commit yang dibuat oleh workflow Sync menggunakan token GitHub tidak mencetuskan workflow `push` biasa; sebab itu `deploy.yml` juga mendengar `workflow_run` selepas Sync berjaya.

Kedua-dua workflow menganggap cawangan lalai repositori ialah `main` (`ref: main`, `branches: [main]` dan `git push origin HEAD:main`). Jika repositori anda menggunakan nama cawangan lain, tukar ketiga-tiga rujukan itu sebelum mengaktifkan workflow.

`deploy.yml` menerbitkan keseluruhan akar repositori sebagai artifak GitHub Pages. Fail `.nojekyll` memastikan fail statik tidak diproses oleh Jekyll.

## PWA

Laman juga boleh dipasang sebagai aplikasi di Chrome Android melalui manifest Web App. Fail yang diperlukan:

- `manifest.webmanifest` — nama `Perpustakaan Trial SPM`, akhiran pendek `Trial SPM`, `display: standalone`, warna tema `#f4eee1`, dan laluan relatif kerana laman berada dalam subfolder GitHub Pages.
- `icons/icon-192.png`, `icons/icon-512.png`, `icons/icon-maskable-512.png` — ikon aplikasi (maskable mempunyai ruang selamat khas).
- `icons/favicon.svg`, `icons/favicon-32.png`, `icons/apple-touch-icon.png` — favicon dan ikon Apple.
- `sw.js` — service worker sederhana. Semua permintaan GET rentan ke pelayan dijalankan dahulu; respons 200 kemudian disimpan dalam cache. Jika tidak ada sambungan, laman dan aset shell dimuatkan dari cache. Permintaan Google Drive (PDF, audio, gambar) tidak disentuh oleh service worker.

## Had dan risiko

- Folder Google Drive dan semua fail yang hendak dipaparkan mesti boleh diakses secara awam.
- `embeddedfolderview` bukan API rasmi Google dan boleh berubah; kegagalan sync, halaman blokir atau susutan luar biasa tidak menimpa manifest terakhir yang baik.
- Manifest semasa ialah kira-kira 1.25 MB mentah (lebih kurang 305 KB selepas gzip) untuk 1,880 folder dan 4,932 fail. Ia dimuatkan sekali pada lawatan pertama dan boleh menjadi lebih perlahan pada rangkaian mudah alih yang lemah.
- Fail yang besar atau memerlukan pengesahan Google akan membuka halaman pengesahan dalam tab baharu semasa dimuat turun; halaman perpustakaan tidak pernah digantikan.
- Google menyekat permintaan fail terus rentas tapak daripada pelayar (PDF, audio dan gambar) melalui semakan `Sec-Fetch-Site`. PDF.js tetap digunakan dan akan melukis PDF jika respons Drive membenarkan CORS; apabila disekat, pembaca PDF bertukar secara automatik kepada bingkai pratonton Drive (`/preview`). Gambar menggunakan endpoint thumbnail Drive (`/thumbnail`), dan pemain audio bertukar kepada pemain Drive jika elemen audio asli gagal. Semua kandungan ini masih dipaparkan di dalam modal laman.
- Butang **Muat turun** ialah `<button>` yang memanggil `window.open` ke pautan terus `drive.usercontent.google.com` dalam tab baharu. Jika tab disekat oleh pelayar, toast dengan pautan terus dipaparkan. Klik-tengah atau "Buka dalam tab baharu" melalui menu konteks tidak tersedia pada butang ini.
- Carian memaparkan sehingga 40 folder dan 40 fail bagi setiap muatan (bukan 40 keseluruhan); butang **Tunjuk lebih banyak** menambah 40 lagi bagi setiap jenis.
- Tiada analitik, iklan atau kuki. Panggilan pihak ketiga hanya Google Drive untuk kandungan fail dan Apps Script Web App untuk senarai live, label NEW, jumlah bacaan dan susunan Paling popular.
- Jumlah bacaan (popular) disimpan secara berpusat dalam Script Properties Apps Script (kuota percuma: 500 KB jumlah storan properties; kiraan disimpan dalam cebisan 8 KB di bawah kunci `perpustakaan-trial-spm:reads:v1:`). Setiap pembukaan fail direkod sebagai satu bacaan; tiada had kadar khusus di pihak klien, tetapi kuota Apps Script Google terpakai.
- Peta kiraan folder/fail, peta `recent` dan checkpoint `runCountsJob()` disimpan sebagai fail JSON di My Drive (`perpustakaan-trial-spm-counts-active.json` dan `perpustakaan-trial-spm-counts-checkpoint.json`), di luar folder perpustakaan, supaya kuota Script Properties tidak penuh untuk 1,900+ folder. Kunci lama `counts`/`recent` dalam Script Properties dimigrasi/dibersihkan tanpa memadam jumlah bacaan. Permintaan `?action=recent` tidak meninjau seluruh Drive secara rekursif selepas peta itu wujud; jika Apps Script tidak dapat dihubungi, label NEW, kiraan bacaan dan susunan Paling popular gagal secara senyap tanpa merosakkan carian lain.
- Apps Script mempra-kira kiraan folder/fail dan peta recent melalui fungsi trigger masa `runCountsJob()` (setiap 15 minit dicadangkan; peta disegarkan kira-kira setiap 6 jam). Kerja crawl menyimpan checkpoint dalam fail JSON Drive dan menyambung pada larian seterusnya jika menghampiri had masa; permintaan folder hanya membaca peta siap daripada cache/fail JSON dan tidak mengira subfolder secara rekursif. Respons folder disemak dalam cache dahulu sebelum sebarang panggilan Drive, dan peta kiraan aktif turut dicache dalam CacheService. Folder yang belum ada dalam peta siap tidak menyertakan `folderCount`/`fileCount` dan dipaparkan sebagai "…". Selepas mengubah `apps-script.txt`, deploy semula sebagai **New version** dan pastikan trigger masa untuk `runCountsJob` dipasang.
- **Kelas Percuma** menggunakan `KELAS_SHEET_ID` (`1GEblkggg3rZmPg064EqPqKrgxksyvCSTDH7zVKVA6ns`) dan `KELAS_POSTER_FOLDER_ID` (`1JHc517BFHw-P9QzeOK7DSEebPxK-rcib`) dalam `apps-script.txt`. Jalankan `setupKelas()` sekali daripada editor Apps Script untuk menyemak/mencipta tab `Kelas` dengan header `A1:I1` (Tajuk, Subjek, Penganjur, Tarikh, Masa, Platform, Link kelas, Link poster, Info), menjadikan kolum Masa (E) teks biasa dan mengesahkan folder poster. Endpoint `?action=kelas` membaca baris, menukar tarikh kepada `dateKey`, menolak pautan bukan `http(s)` dan memadankan poster Drive mengikut ID fail atau nama fail/tajuk; respons dicache 5 minit dalam CacheService. Kolum Masa menerima format seperti `2-3`, `5.00-6.00`, `8.30-10.00 mlm`, `9-11 pagi` dan `20:30-21:30`; tanpa penanda pagi/mlm jam 1–11 dikira petang/malam, 12 ialah tengah hari, dan tiada masa tamat bermaksud 1 jam. Kolum Info (I) ialah keterangan pilihan; jika diisi, kad memaparkan dua baris pertama dengan butang **Baca lagi**. Kelas yang waktu tamatnya sudah berlalu (waktu Malaysia) disembunyikan oleh penapis **Sembunyikan kelas lepas** tanpa memadam baris Sheet.
- PDF.js 6.5.438 di-vendor di bawah lesen Apache License 2.0; lihat `vendor/pdfjs/LICENSE`.
- Pembina projek tidak menjalankan `git push` atau deploy secara automatik.

## Ujian

Semua ujian:

```bash
python3 -m unittest discover -s tests -p 'test_*.py' -v
```

Ujian unit dan integriti manifest sahaja (tiada pelayar diperlukan):

```bash
python3 -m unittest tests.test_sync tests.test_manifest -v
```

Ujian statik PWA (manifest, ikon PNG, pautan HTML, service worker) tanpa pelayar:

```bash
python3 -m unittest tests.test_pwa.PwaAssetTest -v
```

Ujian pelayar menggunakan Playwright untuk Python dengan Chromium. Jika Playwright tidak mempunyai Node terbundel, tetapkan `PLAYWRIGHT_NODEJS_PATH` kepada binari Node yang serasi:

```bash
PLAYWRIGHT_NODEJS_PATH=/laluan/ke/node python3 -m unittest tests.test_ui -v
```

Ujian PDF.js menggunakan respons CORS yang dipenuhi melalui pintasan rangkaian dan PDF dua halaman sintetik; fallback pratonton tertanam diuji secara berasingan.
