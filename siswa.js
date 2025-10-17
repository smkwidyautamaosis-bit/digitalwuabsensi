// Variabel global untuk menyimpan listener Firestore
let unsubscribe;

// --- Inisialisasi Halaman ---
document.addEventListener('DOMContentLoaded', () => {
    // Menghubungkan tombol dengan fungsi
    const importBtn = document.getElementById('import-btn');
    if (importBtn) importBtn.addEventListener('click', importSiswaFromJSON);

    const generateAllQrBtn = document.getElementById('generate-all-qr-btn');
    if (generateAllQrBtn) generateAllQrBtn.addEventListener('click', generateQrForAllSiswa);
    
    const deleteAllBtn = document.getElementById('delete-all-btn');
    if(deleteAllBtn) deleteAllBtn.addEventListener('click', deleteAllSiswa);

    // Menghubungkan tombol download semua QR
    const downloadAllQrBtn = document.getElementById('download-all-qr-btn');
    if (downloadAllQrBtn) {
        downloadAllQrBtn.addEventListener('click', () => {
            // Memeriksa apakah fungsi sudah ada sebelum memanggilnya
            if (typeof generateAllStudentCardsPDF === 'function') {
                generateAllStudentCardsPDF();
            } else {
                console.error("Fungsi generateAllStudentCardsPDF tidak ditemukan. Pastikan pdf-generator.js dimuat dengan benar.");
                showToast("Gagal memulai unduhan PDF. Coba muat ulang halaman.", "error");
            }
        });
    }


    // Mengisi dan mengatur filter kelas
    const kelasFilterSelect = document.getElementById('kelas-filter-select');
    if (kelasFilterSelect) {
        
        // Coba muat kelas dari cache, jika tidak ada, muat dari Firestore
        const activeKelas = JSON.parse(sessionStorage.getItem('activeKelasList'));
        if (activeKelas) {
            populateKelasDropdown('kelas-filter-select', activeKelas);
            // Muat data untuk kelas pertama secara default
            if (activeKelas.length > 0) {
                kelasFilterSelect.value = activeKelas[0];
                loadSiswaByKelas(activeKelas[0]);
            }
        }
        
        kelasFilterSelect.addEventListener('change', (e) => {
            loadSiswaByKelas(e.target.value);
        });
    }
});


/**
 * Memuat dan menampilkan data siswa dari Firebase berdasarkan kelas yang dipilih.
 * @param {string} kelas - Nama kelas yang akan dimuat.
 */
function loadSiswaByKelas(kelas) {
    const tableBody = document.getElementById('siswa-table-body');
    if (!tableBody) return;

    if (!kelas) {
        tableBody.innerHTML = '<tr><td colspan="4" class="text-center">Silakan pilih kelas untuk menampilkan data.</td></tr>';
        return;
    }

    // Hentikan listener sebelumnya jika ada
    if (unsubscribe) unsubscribe();

    const siswaRef = db.collection('siswa').doc(kelas).collection('data');

    unsubscribe = siswaRef.onSnapshot(snapshot => {
        tableBody.innerHTML = ''; // Kosongkan tabel sebelum mengisi
        if (snapshot.empty) {
            tableBody.innerHTML = `<tr><td colspan="4" class="text-center">Belum ada data siswa untuk kelas ${kelas.replace(/_/g, ' ')}.</td></tr>`;
            return;
        }

        // Simpan data ke array sementara untuk diurutkan
        let siswaDocs = [];
        snapshot.forEach(doc => siswaDocs.push(doc.data()));
        
        // Urutkan berdasarkan NIS
        siswaDocs.sort((a, b) => a.nis.localeCompare(b.nis));

        // Tampilkan data yang sudah diurutkan
        siswaDocs.forEach(siswa => {
            const qrCodeHTML = siswa.qrcodeBase64 
                ? `<img src="${siswa.qrcodeBase64}" alt="QR Code ${siswa.nama}" class="qr-code-img">`
                : 'Belum Dibuat';
            
            // Nama siswa menjadi link ke profil
            const namaSiswaHTML = `<a href="profil.html?nis=${siswa.nis}" class="nama-link">${siswa.nama}</a>`;

            const row = `
                <tr>
                    <td>${siswa.nis}</td>
                    <td>${namaSiswaHTML}</td>
                    <td>${siswa.kelas.replace(/_/g, ' ')}</td>
                    <td>${qrCodeHTML}</td>
                </tr>
            `;
            tableBody.innerHTML += row;
        });
    }, error => {
        console.error("Error memuat data siswa:", error);
        tableBody.innerHTML = `<tr><td colspan="4" class="text-center">Gagal memuat data.</td></tr>`;
    });
}


/**
 * Mengimpor data siswa dari file JSON ke Firestore dengan deteksi duplikat yang lebih baik.
 */
async function importSiswaFromJSON() {
    const statusEl = document.getElementById('process-status');
    const updateStatus = (msg) => {
        if (statusEl) statusEl.textContent = msg;
        console.log(`[Import] ${msg}`);
    };

    updateStatus('Memulai proses impor...');

    try {
        updateStatus('Mengunduh file data/siswa.json...');
        const response = await fetch('data/siswa.json?cache_bust=' + new Date().getTime());
        if (!response.ok) {
            throw new Error(`Gagal memuat file data/siswa.json (Status: ${response.status}).`);
        }
        
        const jsonData = await response.text();
        updateStatus('Mem-parsing data JSON...');
        let siswaData;
        try {
            siswaData = JSON.parse(jsonData);
        } catch (e) {
            throw new Error('Gagal mem-parsing file siswa.json. Periksa sintaks.');
        }
        
        if (Object.keys(siswaData).length === 0) {
            throw new Error('File data/siswa.json kosong.');
        }

        // --- Deteksi Duplikat yang Disempurnakan ---
        const nisTracker = {}; // Objek untuk melacak NIS dan nama
        let duplicates = [];

        for (const [kelas, daftarSiswa] of Object.entries(siswaData)) {
            for (const siswa of daftarSiswa) {
                if (!nisTracker[siswa.nis]) {
                    nisTracker[siswa.nis] = []; // Buat array jika NIS baru
                }
                nisTracker[siswa.nis].push(`${siswa.nama} (Kelas ${kelas.replace(/_/g, ' ')})`);
            }
        }

        // Cari NIS yang digunakan lebih dari sekali
        for (const nis in nisTracker) {
            if (nisTracker[nis].length > 1) {
                duplicates.push(`NIS ${nis} digunakan oleh: ${nisTracker[nis].join(' dan ')}`);
            }
        }
        
        // Jika ditemukan duplikat, batalkan impor dan tampilkan pesan error
        if (duplicates.length > 0) {
            const errorMessage = `Ditemukan NIS duplikat dalam file JSON! Impor dibatalkan. Harap perbaiki data berikut:\n\n${duplicates.join('\n')}`;
            throw new Error(errorMessage);
        }
        // --- Akhir Deteksi Duplikat ---


        let totalSiswa = 0;
        for (const kelas in siswaData) {
            totalSiswa += siswaData[kelas].length;
        }
        updateStatus(`Ditemukan ${totalSiswa} total siswa. Memulai penyimpanan...`);

        const batch = db.batch();
        for (const [kelas, daftarSiswa] of Object.entries(siswaData)) {
            updateStatus(`Memproses kelas ${kelas.replace(/_/g, ' ')}...`);
            for (const siswa of daftarSiswa) {
                if (!siswa.nis || !siswa.nama) {
                    console.warn(`Data siswa tidak lengkap dilewati:`, siswa);
                    continue;
                }
                
                const siswaRef = db.collection('siswa').doc(kelas).collection('data').doc(String(siswa.nis));
                batch.set(siswaRef, {
                    nis: String(siswa.nis),
                    nama: siswa.nama,
                    kelas: kelas,
                    qrcodeBase64: null // Set QR ke null saat impor awal
                });
            }
        }

        await batch.commit();
        
        updateStatus('');
        showToast('Impor data siswa berhasil!', 'success');
        
    } catch (error) {
        console.error('Gagal mengimpor siswa:', error);
        updateStatus('Proses impor gagal. Lihat konsol untuk detail.');
        showToast(error.message, 'error');
    }
}

/**
 * Membuat QR code untuk semua siswa yang belum memilikinya.
 */
async function generateQrForAllSiswa() {
    const statusEl = document.getElementById('process-status');
    const updateStatus = (msg) => { if (statusEl) statusEl.textContent = msg; };
    
    updateStatus('Memulai pembuatan QR Code...');
    try {
        const activeKelas = JSON.parse(sessionStorage.getItem('activeKelasList')) || [];
        if (activeKelas.length === 0) {
            throw new Error("Daftar kelas aktif tidak ditemukan. Coba muat ulang halaman.");
        }

        for (const kelas of activeKelas) {
            updateStatus(`Memeriksa kelas ${kelas.replace(/_/g, ' ')}...`);
            const siswaRef = db.collection('siswa').doc(kelas).collection('data');
            const snapshot = await siswaRef.get();
            if (snapshot.empty) continue;

            const batch = db.batch();
            let updates = 0;
            // Gunakan Promise.all untuk mempercepat pembuatan QR code
            const qrPromises = snapshot.docs.map(async doc => {
                const siswa = doc.data();
                if (!siswa.qrcodeBase64) {
                    const qrString = `smkwu_${siswa.kelas}_${siswa.nis}`;
                    const qrCodeBase64 = await generateQrCode(qrString); // Fungsi dari qr.js
                    batch.update(doc.ref, { qrcodeBase64: qrCodeBase64 });
                    updates++;
                }
            });
            await Promise.all(qrPromises);

            if (updates > 0) {
                updateStatus(`Menyimpan ${updates} QR Code baru untuk kelas ${kelas.replace(/_/g, ' ')}...`);
                await batch.commit();
            }
        }
        updateStatus('');
        showToast('Semua QR Code berhasil dibuat!', 'success');
    } catch (error) {
        console.error('Gagal membuat QR Code:', error);
        updateStatus('Proses pembuatan QR Code gagal.');
        showToast('Gagal membuat QR Code. Cek konsol.', 'error');
    }
}

/**
 * Menghapus semua data siswa dari Firestore.
 */
async function deleteAllSiswa() {
    if (!confirm("PERINGATAN: Aksi ini akan menghapus SEMUA data siswa dari SEMUA kelas. Lanjutkan?")) return;
    if (!confirm("Konfirmasi kedua: Yakin ingin menghapus semua data siswa?")) return;
    
    const statusEl = document.getElementById('process-status');
    const updateStatus = (msg) => { if (statusEl) statusEl.textContent = msg; };

    updateStatus('Memulai proses penghapusan...');
    try {
        // Mengambil semua daftar kelas dari konstanta, bukan hanya yang aktif
        const allKelas = KELAS_LIST; 

        for(const kelas of allKelas) {
            updateStatus(`Menghapus data kelas ${kelas.replace(/_/g, ' ')}...`);
            const snapshot = await db.collection('siswa').doc(kelas).collection('data').get();
            if (snapshot.empty) continue;
            
            const batch = db.batch();
            snapshot.docs.forEach(doc => batch.delete(doc.ref));
            await batch.commit();
        }
        updateStatus('');
        showToast('Semua data siswa telah berhasil dihapus.', 'success');
    } catch (error) {
        console.error('Gagal menghapus data siswa:', error);
        updateStatus('Proses penghapusan gagal.');
        showToast('Gagal menghapus data. Cek konsol.', 'error');
    }
}

