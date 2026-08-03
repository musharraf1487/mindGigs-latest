// Firebase configuration — reads from environment variables
import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDdzGx1e4JRX8kEYLpTV_ulY4mM3R1G2aQ",
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "mindgigs-62f27.firebaseapp.com",
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "mindgigs-62f27",
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "mindgigs-62f27.firebasestorage.app",
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "856428049510",
    appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:856428049510:web:9276e3f88909ae0425a9a7",
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || "G-Z3MHRP34F8"
};

// Initialize Firebase
// Exported so config/storage.js can attach to this exact app instance.
export const app = initializeApp(firebaseConfig);

// Initialize Firebase services
//
// Storage is NOT here on purpose — see config/storage.js. It is only used by
// the expert dashboard and the onboarding wizard, both lazily loaded, and
// initialising it here dragged ~33 KB of SDK onto every public page.
export const auth = getAuth(app);
export const db = getFirestore(app);
