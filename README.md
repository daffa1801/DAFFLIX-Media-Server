# 🎥 DAFFLIX - Personal Home Media Server

DAFFLIX adalah aplikasi server streaming media lokal premium dengan antarmuka (UI/UX) modern berbasis web yang menyerupai Netflix. Didesain menggunakan prinsip **Glassmorphism**, DAFFLIX menggabungkan visual premium yang harmonis dengan performa backend tingkat komersial yang cepat, aman, dan sangat andal.

---

## ✨ Fitur Utama

### 🎨 1. Desain Premium & UI/UX Interaktif
* **Glassmorphic Theme**: Antarmuka transparan dengan blur latar belakang yang menawan, transisi warna harmonis, dan tipografi modern (Inter/Outfit).
* **Multi-Profil Cerdas**: Mendukung profil kustom, termasuk profil khusus Anak-Anak (**Kids Mode**) dan profil Utama yang dilindungi PIN keamanan.
* **Premium Toast Notifications**: Seluruh dialog `alert()` bawaan browser digantikan oleh notifikasi meluncur (slide-in) glassmorphic yang indah.
* **Player Kontrol HUD & Buffer Spinner**:
  * Spinner buffering premium di tengah layar saat koneksi lambat atau seeking berjalan.
  * Umpan balik visual instan (Toast HUD) untuk shortcut keyboard player (Play/Pause, Arrow kiri/kanan untuk melompat ±10 detik, Arrow atas/bawah untuk volume, F untuk Layar Penuh, dan kontrol kecepatan).

### 🚀 2. Optimasi Backend & Performa Ekstrem
* **In-Memory Library Cache**: API responsif kilat (<20ms) karena pustaka media disimpan di memory cache server. Meniadakan hambatan event-loop Node.js yang biasa membeku saat membaca ribuan file disk secara sinkronus.
* **Asynchronous Media Scanning**: Pemindaian folder media fisik dilakukan di latar belakang secara asinkronus (non-blocking). Pustaka disk dipantau secara langsung menggunakan file watcher otomatis.
* **SQLite Indexing**: Optimasi database SQLite menggunakan indexing terarah pada riwayat episode serial TV untuk rendering data instan.

### 🛡️ 3. Keamanan Tingkat Tinggi
* **PIN Bypass Failsafe**: Profil dilindungi oleh **Cryptographically Secure Session Tokens**. Jika sistem mendeteksi akses profil dewasa tanpa token valid, server otomatis mendowngrade sesi ke mode anak-anak (**Kids Mode Failsafe**) dan menyaring kata kunci dewasa pada judul, genre, atau ringkasan media.
* **Windows Directory Traversal Protection**: Pemrosesan dan verifikasi hak akses direktori file (`isPathAllowed`) dinormalisasi secara peka casing (`.toLowerCase()`) untuk menutup kerentanan keamanan traversal pada filesystem Windows/NTFS.
* **Password Admin SHA-256**: Mengenkripsi password administrator secara aman menggunakan hashing SHA-256 pada file konfigurasi.

### ⚙️ 4. Transcoding Cerdas & Manajemen Subtitle
* **Akselerasi GPU Dinamis**: Transcoding video otomatis mendeteksi encoder hardware VGA terbaik (NVIDIA NVENC `h264_nvenc`, Intel QuickSync, AMD AMF) untuk menghemat penggunaan CPU hingga 90%.
* **Windows MAX_PATH & NTFS 255-Char Bypass**: Menyelesaikan pembatasan penamaan file subtitle panjang di Windows secara cerdas menggunakan hashing MD5 deterministik, menjaga 100% kompatibilitas subtitle lama.
* **FFmpeg Zombie Process Killer**: Listener shutdown global (`SIGINT`/`SIGTERM`) untuk membunuh seluruh proses transcoding FFmpeg yatim piatu saat server dihentikan.

---

## 🛠️ Prasyarat (Prerequisites)

Sebelum menjalankan aplikasi, pastikan Anda memiliki komponen berikut terinstal di komputer Anda:
1. **Node.js** (Versi 18.0 atau lebih baru) - [Download Node.js](https://nodejs.org/)
2. **FFmpeg** (Untuk transcoding video non-MP4 & subtitle on-the-fly)
   * *Catatan*: Taruh executable `ffmpeg.exe` dan `ffprobe.exe` di dalam folder utama proyek, atau pastikan FFmpeg terdaftar di dalam Environment System Path (PATH) Anda.

---

## 🚀 Cara Instalasi & Menjalankan

1. **Unduh Repositori**:
   Unduh zip atau clone repositori ini ke komputer lokal Anda.

2. **Siapkan Konfigurasi**:
   * Duplikat file `config.example.json` dan ganti namanya menjadi `config.json`.
   * Buka `config.json` dan sesuaikan pengaturan seperti API Key TMDB, Subsource API Key, port server, dan folder direktori media Anda.
   ```json
   {
     "mediaPaths": [
       "D:\\Media\\Movies",
       "E:\\Media\\Series"
     ],
     "port": 5000,
     "tmdbApiKey": "KUNCI_API_TMDB_ANDA",
     "subsourceApiKey": "KUNCI_API_SUBSOURCE_ANDA",
     "adminPassword": "admin",
     "useHardwareAcceleration": true
   }
   ```
   > [!TIP]
   > Anda dapat mengisi `"adminPassword": "admin"`. Pada startup pertama kali, server DAFFLIX secara otomatis akan mendeteksi dan mengubah password teks biasa Anda menjadi format hash SHA-256 yang aman di dalam file `config.json`.

3. **Jalankan Server**:
   * **Windows**: Cukup klik dua kali berkas **`jalankan.bat`**. Skrip ini akan otomatis memeriksa instalasi Node.js, menginstal dependensi (`npm install`), membebaskan Port 5000 dari sesi gantung sebelumnya, menyalakan server, dan membuka peramban web (browser) langsung ke halaman DAFFLIX (`http://localhost:5000`).
   * **Sistem Lain (Linux/macOS)**:
     Buka terminal di folder proyek dan jalankan perintah:
     ```bash
     npm install
     npm start
     ```

---

## 📁 Struktur Folder Proyek

```text
├── public/                 # File antarmuka web klien (HTML, CSS, JS)
│   ├── index.html          # Halaman markup utama (glassmorphic layout)
│   ├── styles.css          # Desain sistem premium CSS (glassmorphism & animations)
│   └── app.js              # Logika frontend (state rendering, player HUD, API integrations)
├── config.example.json     # Templat konfigurasi default
├── jalankan.bat            # Skrip startup otomatis sekali klik untuk sistem Windows
├── package.json            # Daftar dependensi modul Node.js
├── server.js               # Backend logika server inti (Express, SQLite, FFmpeg transcode)
├── .gitignore              # Konfigurasi pengecualian unggah file Git
└── README.md               # Dokumentasi panduan aplikasi (File ini)
```

---

## 🛡️ Lisensi & Kontribusi

Proyek ini dilisensikan di bawah lisensi ISC. Kontribusi dan saran peningkatan desain visual atau optimasi kode selalu terbuka dengan mengirimkan *Pull Request* atau membuka *Issue* di repositori ini.

---
*Dibuat dengan dedikasi penuh untuk menyajikan pengalaman Netflix lokal terbaik langsung dari penyimpanan pribadi Anda.* 🎬
