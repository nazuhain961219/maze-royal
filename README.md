# Maze Royale

Permainan labirin langsung untuk 2–20 pemain manusia dalam satu bilik. Hos menggunakan dashboard di komputer dan peserta menyertai melalui pelayar telefon.

## Jalankan

Gunakan Node.js 20 atau lebih baharu.

```bash
npm ci
npm start
```

Pelayan mendengar pada port 3000 di semua antara muka rangkaian. Buka alamat pelayan pada laluan `/`, cipta bilik dan kongsi kod QR, pautan atau PIN. Peserta boleh memasukkan PIN secara manual pada laluan `/join`. Untuk acara dalam rangkaian setempat, buka dashboard melalui alamat IP LAN komputer pelayan supaya QR mengandungi alamat yang boleh dicapai peranti peserta. Semua peserta perlu dapat mencapai pelayan tersebut. Untuk acara jarak jauh, hos aplikasi Node.js ini di alamat HTTPS yang boleh dibuka oleh peserta. Proksi perlu membenarkan trafik Socket.IO pada `/socket.io/`.

## Main

- Hos boleh menetapkan 2–20 tempat, tempoh 1–10 minit dan kesukaran. Mulakan selepas sekurang-kurangnya dua pemain aktif.
- Gunakan pad arah pada telefon atau anak panah dan WASD pada papan kekunci. Bulatan sian menghubungkan dua sisi arena. Garisan ungu bertitik menandakan laluan rahsia.
- Objek biasa memberi 10 mata, emas 50 dan berlian 100. Power bertahan selama 8.5 saat dan memberi 200 mata bagi setiap musuh yang ditangkap. Ditangkap musuh mengurangkan 30 mata hingga minimum sifar dan pemain muncul semula dengan perlindungan sementara.
- Hos boleh menjeda, menyambung, menamatkan atau memulakan semula pusingan. Main lagi membuka lobi dengan PIN yang sama. Skor seri berkongsi kedudukan.

Bilik disimpan dalam memori proses Node.js. Muat semula tab untuk menyambung semula sesi yang sama. Memulakan semula proses pelayan menetapkan semula semua bilik. Gunakan satu proses pelayan per acara.
