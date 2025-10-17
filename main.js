/*
 * Nama File: main.js
 * Deskripsi: Logika utama untuk dashboard admin dan fungsi global.
 * Versi: 12.0 (Perbaikan Alur Konfirmasi Admin)
*/

// === Konstanta & Variabel Global ===
window.MASTER_KELAS_LIST = [
    'X_AP', 'X_KULINER', 'X_BANK', 'X_ULP',
    'XI_AP_1', 'XI_AP_2', 'XI_KULINER', 'XI_BANK', 'XI_ULP',
    'XII_AP_1', 'XII_AP_2', 'XII_KULINER_1', 'XII_KULINER_2', 'XII_BANK', 'XII_ULP'
];
const GOOGLE_SHEET_URL = "https://script.google.com/macros/s/AKfycbwv5TBHyhE0NI3NRw5sUEuLQaWS4HoHTRjDStNRWERxHYgqg7zY60DGADlm4NHGwds5Mw/exec";
window.KELAS_LIST = [];


// === Inisialisasi Aplikasi ===
document.addEventListener('DOMContentLoaded', () => {
    initializeApp();
});

async function initializeApp() {
    await loadActiveKelasList();
    checkAuth();
    attachCommonListeners();
    initializePageSpecificLogic();
}

async function loadActiveKelasList() {
    const cachedKelas = sessionStorage.getItem('activeKelasList');
    if (cachedKelas) {
        window.KELAS_LIST = JSON.parse(cachedKelas);
        return;
    }
    try {
        const settingsRef = db.collection('settings').doc('kelas_status');
        const doc = await settingsRef.get();
        if (doc.exists) {
            const settings = doc.data();
            window.KELAS_LIST = window.MASTER_KELAS_LIST.filter(kelas => settings[kelas] !== false);
        } else {
            window.KELAS_LIST = [...window.MASTER_KELAS_LIST];
        }
        sessionStorage.setItem('activeKelasList', JSON.stringify(window.KELAS_LIST));
    } catch (error) {
        console.error("Gagal memuat pengaturan kelas:", error);
        window.KELAS_LIST = [...window.MASTER_KELAS_LIST];
    }
}

function attachCommonListeners() {
    document.body.addEventListener('click', function(e) {
        if (e.target.closest('.logout-btn')) {
            e.preventDefault();
            sessionStorage.clear();
            showToast('Logout berhasil!', 'success');
            setTimeout(() => { window.location.href = 'login.html'; }, 1000);
        }
    });
}

function initializePageSpecificLogic() {
    const currentPage = window.location.pathname.split('/').pop();
    if (currentPage === 'admin.html') {
        initializeAdminDashboard();
    }
    if (currentPage === 'index.html') {
        populateKelasDropdown('kelas-select');
        document.getElementById('manual-attendance-form').addEventListener('submit', handleManualAttendance);
    }
}

function checkAuth() {
    const user = JSON.parse(sessionStorage.getItem('loggedInUser'));
    const currentPage = window.location.pathname.split('/').pop();
    const adminPages = ['admin.html', 'siswa.html', 'absensi.html', 'rekap.html', 'statistik.html', 'profil.html', 'konfirmasi.html', 'pengaturan.html'];
    const waliKelasPages = ['walikelas.html', 'profil.html'];
    const piketPages = ['piket.html'];

    if (!user) {
        if (adminPages.includes(currentPage) || waliKelasPages.includes(currentPage) || piketPages.includes(currentPage)) {
            window.location.href = 'login.html';
        }
        return;
    }

    if (user.role === 'admin' && !adminPages.includes(currentPage)) {
        if (!['login.html', 'index.html', ...waliKelasPages, ...piketPages].includes(currentPage)) {
             window.location.href = 'admin.html';
        }
    } else if (user.role === 'wali_kelas' && !waliKelasPages.includes(currentPage)) {
         if (!['login.html', 'index.html', ...adminPages, ...piketPages].includes(currentPage)) {
            window.location.href = 'walikelas.html';
        }
    } else if (user.role === 'guru_piket' && !piketPages.includes(currentPage)) {
         if (!['login.html', 'index.html', ...adminPages, ...waliKelasPages].includes(currentPage)) {
            window.location.href = 'piket.html';
        }
    }
}

function initializeAdminDashboard() {
    const today = getLocalDateString();
    db.collection('absensi').doc(today).collection('data')
      .orderBy('timestamp', 'desc')
      .onSnapshot(snapshot => {
        let allDocs = snapshot.docs.map(doc => doc.data());
        renderDailyRecapTable(allDocs);
    }, error => {
        console.error("Gagal memuat data real-time:", error);
        showToast('Gagal memuat data harian.', 'error');
    });

    const selesaiAbsensiBtn = document.getElementById('selesai-absensi-btn');
    if (selesaiAbsensiBtn) {
        selesaiAbsensiBtn.addEventListener('click', handleSelesaiAbsensi);
    }
}

function renderDailyRecapTable(docs) {
    const tableBody = document.getElementById('rekap-table-body');
    if (!tableBody) return;
    
    tableBody.innerHTML = '';
    if (docs.length === 0) {
        tableBody.innerHTML = '<tr><td colspan="5" style="text-align:center;">Belum ada data absensi hari ini.</td></tr>';
        return;
    }
    docs.forEach(data => {
        const statusClass = data.status === 'Hadir (Telat)' ? 'status-telat' : 
                            data.status === 'Alpha' ? 'status-alpha' : 'status-hadir';
        const namaLink = `<a href="profil.html?nis=${data.nis}" class="nama-link">${data.nama || '-'}</a>`;

        tableBody.innerHTML += `
            <tr>
                <td>${data.nis || '-'}</td>
                <td>${namaLink}</td>
                <td>${(data.kelas || '').replace(/_/g, ' ')}</td>
                <td>${data.waktu || '-'}</td>
                <td><span class="status ${statusClass}">${data.status || 'Hadir'}</span></td>
            </tr>
        `;
    });
}

// --- PERBAIKAN LOGIKA ---
// Sekarang fungsi ini akan mengirim siswa ke daftar tunggu konfirmasi, bukan langsung menandai Alpha.
async function handleSelesaiAbsensi() {
    if (!confirm("Apakah Anda yakin? Siswa yang belum hadir akan dikirim ke halaman konfirmasi untuk ditinjau.")) {
        return;
    }
    showToast("Mengirim siswa untuk dikonfirmasi...", "info");
    const today = getLocalDateString();
    const batch = db.batch();
    let pendingCount = 0;
    try {
        const attendedSnapshot = await db.collection('absensi').doc(today).collection('data').get();
        const attendedNis = new Set(attendedSnapshot.docs.map(doc => doc.id));
        
        // Cek juga siswa yang sudah ada di daftar tunggu
        const pendingSnapshot = await db.collection('pending_confirmations').where('tanggal', '==', today).get();
        const alreadyPendingNis = new Set(pendingSnapshot.docs.map(doc => doc.data().nis));

        for (const kelas of window.KELAS_LIST) {
            const allSiswaSnapshot = await db.collection('siswa').doc(kelas).collection('data').get();
            allSiswaSnapshot.forEach(doc => {
                const siswa = doc.data();
                // Kirim jika belum hadir DAN belum ada di daftar tunggu
                if (!attendedNis.has(siswa.nis) && !alreadyPendingNis.has(siswa.nis)) {
                    const pendingRecord = {
                        nis: siswa.nis,
                        nama: siswa.nama,
                        kelas: siswa.kelas,
                        tanggal: today,
                        status: 'pending' // Status awal
                    };
                    // Gunakan ID unik untuk mencegah duplikasi jika tombol diklik berkali-kali
                    const docRef = db.collection('pending_confirmations').doc(`${today}_${siswa.nis}`);
                    batch.set(docRef, pendingRecord);
                    pendingCount++;
                }
            });
        }
        if (pendingCount > 0) {
            await batch.commit();
            showToast(`${pendingCount} siswa berhasil dikirim ke halaman Konfirmasi.`, "success");
        } else {
            showToast("Tidak ada siswa baru yang perlu dikonfirmasi.", "info");
        }
    } catch (error) {
        console.error("Gagal mengirim siswa untuk konfirmasi:", error);
        showToast("Terjadi kesalahan. Cek konsol.", "error");
    }
}

async function handleManualAttendance(e) {
    e.preventDefault();
    const kelas = document.getElementById('kelas-select').value;
    const nis = document.getElementById('nis-input').value;
    const status = document.getElementById('status-select').value;
    if (!kelas || !nis || !status) {
        showToast("Semua kolom harus diisi.", "error");
        return;
    }
    const today = getLocalDateString();
    try {
        const attendanceRef = db.collection('absensi').doc(today).collection('data').doc(nis);
        const siswaRef = db.collection('siswa').doc(kelas).collection('data').doc(nis);
        const [attDoc, siswaDoc] = await Promise.all([attendanceRef.get(), siswaRef.get()]);
        if (attDoc.exists) {
            showToast(`Siswa dengan NIS ${nis} sudah terdata hari ini.`, 'warning');
            return;
        }
        if (!siswaDoc.exists) {
            showToast(`Data siswa NIS ${nis} tidak ditemukan.`, 'error');
            return;
        }
        const siswaData = siswaDoc.data();
        const now = new Date();
        let finalStatus = status;
        if (status === 'Hadir') {
            const lateThreshold = new Date();
            lateThreshold.setHours(6, 30, 0, 0);
            if (now > lateThreshold) finalStatus = 'Hadir (Telat)';
        }
        const attendanceRecord = {
            nis: siswaData.nis,
            nama: siswaData.nama,
            kelas: siswaData.kelas,
            status: finalStatus,
            waktu: finalStatus.includes('Hadir') ? now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-',
            timestamp: serverTimestamp(),
            metode: 'manual'
        };
        await attendanceRef.set(attendanceRecord);
        await sendToGoogleSheet(attendanceRecord);
        showSuccessPopup(); 
        e.target.reset();
    } catch (error) {
        console.error('Gagal menyimpan absensi manual:', error);
        showToast('Gagal menyimpan absensi. Cek konsol.', 'error');
    }
}

function getLocalDateString() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function formatDateToYYYYMMDD(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function populateKelasDropdown(id) {
    const kelasSelect = document.getElementById(id);
    if (kelasSelect) {
        kelasSelect.innerHTML = '<option value="">-- Pilih Kelas --</option>';
        window.KELAS_LIST.forEach(kelas => {
            const option = document.createElement('option');
            option.value = kelas;
            option.textContent = kelas.replace(/_/g, ' ');
            kelasSelect.appendChild(option);
        });
    }
}

function populateTahunDropdown(id) {
    const select = document.getElementById(id);
    if (!select) return;
    const currentYear = new Date().getFullYear();
    select.innerHTML = '';
    for (let year = currentYear; year >= 2023; year--) {
        select.add(new Option(year, year));
    }
}

function populateBulanDropdown(id) {
    const select = document.getElementById(id);
    if (!select) return;
    const namaBulan = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
    select.innerHTML = '<option value="">-- Pilih Bulan --</option>';
    for (let i = 0; i < 12; i++) {
        const monthValue = String(i + 1).padStart(2, '0');
        select.add(new Option(namaBulan[i], monthValue));
    }
}

function showSuccessPopup() {
    const popup = document.getElementById('success-popup');
    if (!popup) return;
    popup.classList.add('show');
    setTimeout(() => popup.classList.remove('show'), 2000); 
}

function showToast(message, type = 'success') {
    const toastElement = document.getElementById('toast');
    if (!toastElement) return;
    toastElement.textContent = message;
    toastElement.className = `toast show ${type}`;
    setTimeout(() => { toastElement.className = toastElement.className.replace('show', '') }, 4000);
}

async function sendToGoogleSheet(data) {
    if (!GOOGLE_SHEET_URL.startsWith('https://')) {
        console.warn("URL Google Sheet belum dikonfigurasi di main.js");
        return;
    }
    try {
        await fetch(GOOGLE_SHEET_URL, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Array.isArray(data) ? data : [data])
        });
    } catch (err) {
        console.error('Gagal mengirim data ke Google Sheet:', err);
    }
}

function speakText(text) {
    if (!('speechSynthesis' in window)) {
        console.warn('Browser Anda tidak mendukung fitur notifikasi suara.');
        return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'id-ID';
    utterance.rate = 0.95;
    utterance.pitch = 1.1;
    const speakNow = () => {
        const voices = window.speechSynthesis.getVoices();
        let selectedVoice = voices.find(voice => voice.lang === 'id-ID' && voice.name.toLowerCase().includes('google'));
        if (!selectedVoice) selectedVoice = voices.find(voice => voice.lang === 'id-ID');
        if (selectedVoice) utterance.voice = selectedVoice;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
    };
    if (window.speechSynthesis.getVoices().length > 0) {
        speakNow();
    } else {
        window.speechSynthesis.onvoiceschanged = speakNow;
    }
}

