import { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../firebase/config';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  async function register(email, password, name, role = 'customer') {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await setDoc(doc(db, 'users', cred.user.uid), {
      id: cred.user.uid, name, email, role, createdAt: serverTimestamp(),
    });
    if (role === 'vendor') {
      await setDoc(doc(db, 'vendors', cred.user.uid), {
        id: cred.user.uid, businessName: name, ownerName: name,
        email, phone: '', address: '', status: 'active',
      });
    }
    if (role === 'host_market') {
      await setDoc(doc(db, 'hostMarkets', cred.user.uid), {
        id: cred.user.uid, name, location: '', contact: email,
        status: 'active', createdAt: serverTimestamp(),
      });
    }
    return cred;
  }

  function login(email, password) {
    return signInWithEmailAndPassword(auth, email, password);
  }

  function logout() {
    return signOut(auth);
  }

  // The profile is read once at sign-in; after the user saves a change (e.g. their name), merge it
  // in so the navbar and pages show it without a reload.
  function patchProfile(fields) {
    setUserProfile((p) => (p ? { ...p, ...fields } : p));
  }

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      try {
        if (user) {
          const snap = await getDoc(doc(db, 'users', user.uid));
          setUserProfile(snap.exists() ? snap.data() : null);
        } else {
          setUserProfile(null);
        }
      } catch (err) {
        console.error('Failed to fetch user profile:', err);
        setUserProfile(null);
      } finally {
        setLoading(false);
      }
    });
    return unsub;
  }, []);

  return (
    <AuthContext.Provider value={{ currentUser, userProfile, register, login, logout, patchProfile, loading }}>
      {!loading && children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
