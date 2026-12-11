import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
  type User,
  type UserCredential,
  type Unsubscribe,
} from 'firebase/auth';
import { auth } from '../firebase.js';

export interface AuthResult {
  user: User;
  credential: UserCredential;
}

/**
 * Registrasi pengguna baru menggunakan Email & Password di Firebase Auth.
 */
export async function registerWithEmail(
  email: string,
  password: string,
  displayName?: string
): Promise<AuthResult> {
  const cleanEmail = email.trim().toLowerCase();
  const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);

  if (displayName && displayName.trim().length > 0) {
    await updateProfile(credential.user, {
      displayName: displayName.trim(),
    });
  }

  return {
    user: credential.user,
    credential,
  };
}

/**
 * Login pengguna menggunakan Email & Password di Firebase Auth.
 */
export async function loginWithEmail(
  email: string,
  password: string
): Promise<AuthResult> {
  const cleanEmail = email.trim().toLowerCase();
  const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);

  return {
    user: credential.user,
    credential,
  };
}

/**
 * Logout sesi pengguna aktif dari Firebase Auth.
 */
export async function logoutFirebase(): Promise<void> {
  await signOut(auth);
}

/**
 * Listener perubahan status autentikasi pengguna secara real-time.
 */
export function subscribeAuthState(
  callback: (user: User | null) => void
): Unsubscribe {
  return onAuthStateChanged(auth, callback);
}

/**
 * Mengonversi kode error Firebase Auth menjadi pesan yang ramah dalam bahasa Indonesia.
 */
export function getFirebaseAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Email atau kata sandi tidak cocok.';
    case 'auth/email-already-in-use':
      return 'Alamat email ini sudah terdaftar.';
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/weak-password':
      return 'Kata sandi terlalu lemah. Gunakan minimal 6 karakter.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan gagal. Silakan coba lagi beberapa saat lagi.';
    case 'auth/network-request-failed':
      return 'Koneksi internet bermasalah. Periksa jaringanmu dan coba lagi.';
    default:
      return error instanceof Error
        ? error.message
        : 'Terjadi kesalahan autentikasi Firebase.';
  }
}
