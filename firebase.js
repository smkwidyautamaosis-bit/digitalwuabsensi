// Firebase App configuration
const firebaseConfig = {
  apiKey: "AIzaSyAodmopl3oUuK7j_DqvJwV4-7cY5p-GxQw",
  authDomain: "jadwaldata-e3e1e.firebaseapp.com",
  databaseURL: "https://jadwaldata-e3e1e-default-rtdb.firebaseio.com",
  projectId: "jadwaldata-e3e1e",
  storageBucket: "jadwaldata-e3e1e.appspot.com",
  messagingSenderId: "249517821717",
  appId: "1:249517821717:web:359d7916c8f47feda4e31c",
  measurementId: "G-WKZNYLSG3C"
};

// Initialize Firebase
const app = firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// Membuat variabel global untuk timestamp agar lebih mudah diakses dan stabil.
// Ini akan digunakan oleh file JS lain seperti scan.js
const serverTimestamp = firebase.firestore.FieldValue.serverTimestamp;

