import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  serverTimestamp,
  type QueryConstraint,
  type DocumentData,
  type WithFieldValue,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase.js';

export interface FirestoreUserProfile {
  user_id: string;
  email: string;
  display_name: string;
  created_at?: unknown;
  last_login?: unknown;
  updated_at?: unknown;
}

/**
 * Mengambil dokumen berdasarkan collection & document ID dari Firestore (default).
 */
export async function getDocumentById<T = DocumentData>(
  collectionName: string,
  docId: string
): Promise<(T & { id: string }) | null> {
  const path = `${collectionName}/${docId}`;
  try {
    const snap = await getDoc(doc(db, collectionName, docId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as T) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

/**
 * Mengambil daftar dokumen dalam sebuah collection dengan opsional QueryConstraint.
 */
export async function listCollectionDocuments<T = DocumentData>(
  collectionName: string,
  constraints: QueryConstraint[] = []
): Promise<Array<T & { id: string }>> {
  try {
    const ref = collection(db, collectionName);
    const q = constraints.length > 0 ? query(ref, ...constraints) : ref;
    const snapshot = await getDocs(q);
    return snapshot.docs.map((item) => ({
      id: item.id,
      ...(item.data() as T),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, collectionName);
    return [];
  }
}

/**
 * Menyimpan atau menimpa dokumen dengan ID tertentu di Firestore (default).
 */
export async function upsertDocument<T extends DocumentData>(
  collectionName: string,
  docId: string,
  data: WithFieldValue<T>,
  merge = true
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    await setDoc(
      doc(db, collectionName, docId),
      {
        ...data,
        updatedAt: serverTimestamp(),
      },
      { merge }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Menambahkan dokumen baru dengan auto-generated ID.
 */
export async function addCollectionDocument<T extends DocumentData>(
  collectionName: string,
  data: WithFieldValue<T>
): Promise<string> {
  try {
    const docRef = await addDoc(collection(db, collectionName), {
      ...data,
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, collectionName);
    throw error;
  }
}

/**
 * Memperbarui field tertentu pada dokumen yang sudah ada.
 */
export async function updateDocumentFields(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    await updateDoc(doc(db, collectionName, docId), {
      ...data,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Menghapus dokumen berdasarkan ID.
 */
export async function deleteDocumentById(
  collectionName: string,
  docId: string
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    await deleteDoc(doc(db, collectionName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Helper khusus untuk membaca & menyimpan profil pengguna di `/users/{uid}`.
 */
export async function getUserProfile(uid: string): Promise<(FirestoreUserProfile & { id: string }) | null> {
  return getDocumentById<FirestoreUserProfile>('users', uid);
}

export async function upsertUserProfile(profile: FirestoreUserProfile): Promise<void> {
  await upsertDocument('users', profile.user_id, {
    ...profile,
    created_at: profile.created_at ?? serverTimestamp(),
    last_login: serverTimestamp(),
  });
}
