/*
 * Nama File: profil.js
 * Proyek: Aplikasi Absensi SMK Widya Utama
 * Deskripsi: Logika untuk halaman detail profil absensi siswa.
 * Versi: 1.2 (Perbaikan Logika Statistik & Penanganan Tanggal)
*/

// Variabel global untuk menyimpan data
let currentNis = null;
let studentData = null;
let attendanceData = {}; // { 'YYYY-MM-DD': 'Status' }
let currentDisplayDate = new Date();

document.addEventListener('DOMContentLoaded', () => {
    // 1. Ambil NIS dari URL
    const urlParams = new URLSearchParams(window.location.search);
    currentNis = urlParams.get('nis');

    if (!currentNis) {
        document.body.innerHTML = "<h1>NIS Siswa tidak ditemukan di URL.</h1>";
        return;
    }

    // 2. Muat semua data yang diperlukan
    loadAllData();

    // 3. Tambahkan event listener untuk tombol navigasi bulan
    document.getElementById('prev-month-btn').addEventListener('click', () => changeMonth(-1));
    document.getElementById('next-month-btn').addEventListener('click', () => changeMonth(1));
});

/**
 * Fungsi utama untuk memuat data siswa dan data absensi dari Firestore.
 */
async function loadAllData() {
    try {
        // Ambil data siswa (hanya sekali)
        const studentDoc = await findStudentByNis(currentNis);
        if (!studentDoc) {
            showToast("Data siswa tidak ditemukan.", "error");
            return;
        }
        studentData = studentDoc;
        displayStudentInfo();

        // Ambil semua data absensi untuk siswa ini
        const attendanceSnapshot = await db.collectionGroup('data')
            .where('nis', '==', currentNis)
            .get();
        
        attendanceSnapshot.forEach(doc => {
            const data = doc.data();
            if (data.timestamp && data.timestamp.toDate) {
                // --- PERBAIKAN TIMEZONE ---
                // Menggunakan helper baru dari main.js untuk memastikan tanggal selalu lokal
                const dateKey = formatDateToYYYYMMDD(data.timestamp.toDate());
                if(dateKey) {
                    attendanceData[dateKey] = data.status;
                }
            }
        });

        // Tampilkan data untuk bulan ini
        renderCalendar();
        calculateMonthlyStats();

    } catch (error) {
        console.error("Gagal memuat data profil:", error);
        showToast("Gagal memuat data profil siswa.", "error");
    }
}

/**
 * Mencari data siswa di semua subkoleksi kelas berdasarkan NIS.
 * @param {string} nis - NIS siswa yang dicari.
 * @returns {Promise<object|null>} Data siswa atau null jika tidak ditemukan.
 */
async function findStudentByNis(nis) {
    // Fungsi ini tidak mengalami perubahan
    for (const kelas of KELAS_LIST) {
        const docRef = db.collection('siswa').doc(kelas).collection('data').doc(nis);
        const docSnap = await docRef.get();
        if (docSnap.exists) {
            return docSnap.data();
        }
    }
    return null;
}

/**
 * Menampilkan informasi dasar siswa di header.
 */
function displayStudentInfo() {
    // Fungsi ini tidak mengalami perubahan
    if (!studentData) return;
    document.getElementById('nama-siswa-header').textContent = studentData.nama;
    document.getElementById('kelas-siswa-header').textContent = `${studentData.kelas.replace(/_/g, ' ')} - ${studentData.nis}`;
}

/**
 * Merender kalender untuk bulan yang sedang ditampilkan.
 */
function renderCalendar() {
    // Fungsi ini tidak mengalami perubahan
    const calendarContainer = document.getElementById('calendar-container');
    calendarContainer.innerHTML = '';

    const year = currentDisplayDate.getFullYear();
    const month = currentDisplayDate.getMonth();

    document.getElementById('calendar-month-year').textContent = 
        `${currentDisplayDate.toLocaleString('id-ID', { month: 'long', year: 'numeric' })}`;

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    // Tambah header hari
    const days = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    days.forEach(day => {
        const headerEl = document.createElement('div');
        headerEl.className = 'calendar-header';
        headerEl.textContent = day;
        calendarContainer.appendChild(headerEl);
    });

    // Tambah sel kosong untuk awal bulan
    for (let i = 0; i < firstDay; i++) {
        const emptyCell = document.createElement('div');
        emptyCell.className = 'calendar-day empty';
        calendarContainer.appendChild(emptyCell);
    }

    // Tambah sel untuk setiap hari
    for (let i = 1; i <= daysInMonth; i++) {
        const dayCell = document.createElement('div');
        dayCell.className = 'calendar-day';
        dayCell.textContent = i;
        
        const dateKey = formatDateToYYYYMMDD(new Date(year, month, i));
        const status = attendanceData[dateKey];

        if (status) {
            const dot = document.createElement('div');
            dot.className = 'status-dot';
            if (status === 'Hadir') dot.classList.add('dot-hadir');
            else if (status === 'Hadir (Telat)') dot.classList.add('dot-telat');
            else if (status === 'Alpha') dot.classList.add('dot-alpha');
            else if (status === 'Sakit' || status === 'Izin') dot.classList.add('dot-izin');
            dayCell.appendChild(dot);
        }
        
        calendarContainer.appendChild(dayCell);
    }
}

/**
 * Menghitung dan menampilkan statistik absensi untuk bulan yang ditampilkan.
 */
function calculateMonthlyStats() {
    let hadir = 0, telat = 0, izin = 0, alpha = 0;
    const year = currentDisplayDate.getFullYear();
    const month = currentDisplayDate.getMonth();

    for (const dateKey in attendanceData) {
        // Menggunakan new Date() dengan cara yang aman dari timezone
        const dateParts = dateKey.split('-').map(Number);
        const date = new Date(dateParts[0], dateParts[1] - 1, dateParts[2]);

        if (date.getFullYear() === year && date.getMonth() === month) {
            const status = attendanceData[dateKey];
            
            // --- PERBAIKAN LOGIKA STATISTIK ---
            if (status === 'Hadir') {
                hadir++;
            } else if (status === 'Hadir (Telat)') {
                hadir++; // <-- FIX: Tetap dihitung sebagai hadir
                telat++;
            } else if (status === 'Sakit' || status === 'Izin') {
                izin++;
            } else if (status === 'Alpha') {
                alpha++;
            }
        }
    }
    
    document.getElementById('total-hadir').textContent = hadir;
    document.getElementById('total-telat').textContent = telat;
    document.getElementById('total-izin').textContent = izin;
    document.getElementById('total-alpha').textContent = alpha;
}


/**
 * Mengubah bulan yang ditampilkan (maju atau mundur).
 * @param {number} direction - -1 untuk mundur, 1 untuk maju.
 */
function changeMonth(direction) {
    currentDisplayDate.setMonth(currentDisplayDate.getMonth() + direction);
    renderCalendar();
    calculateMonthlyStats();
}

