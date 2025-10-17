document.addEventListener('DOMContentLoaded', () => {
    const loginForm = document.getElementById('login-form');

    if (loginForm) {
        loginForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const username = document.getElementById('username-input').value;
            const password = document.getElementById('password-input').value;

            if (!username || !password) {
                showToast("Username dan Password harus diisi.", "error");
                return;
            }

            try {
                const usersRef = db.collection('users');
                const querySnapshot = await usersRef.where("username", "==", username).get();

                if (querySnapshot.empty) {
                    showToast('Username tidak ditemukan.', 'error');
                    return;
                }

                const userDoc = querySnapshot.docs[0];
                const userData = userDoc.data();

                if (password === userData.password) {
                    showToast('Login berhasil!', 'success');
                    
                    sessionStorage.setItem('loggedInUser', JSON.stringify({
                        username: userData.username,
                        name: userData.name,
                        role: userData.role,
                        class: userData.class || null
                    }));

                    // Arahkan berdasarkan peran
                    setTimeout(() => {
                        if (userData.role === 'admin') {
                            window.location.href = 'admin.html';
                        } else if (userData.role === 'wali_kelas') {
                            window.location.href = 'walikelas.html';
                        } else if (userData.role === 'guru_piket') { // --- PERUBAHAN ---
                            window.location.href = 'piket.html';
                        } else {
                            showToast('Peran pengguna tidak valid.', 'error');
                        }
                    }, 1000);

                } else {
                    showToast('Password salah, coba lagi.', 'error');
                }

            } catch (error) {
                console.error("Error saat login:", error);
                showToast("Terjadi kesalahan. Cek konsol.", "error");
            }
        });
    }
});
