import {
  GoogleAuthProvider,
  type User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  PRIMARY_ADMIN_EMAIL,
  fetchAdminRecord,
} from '../services/adminService';
import {
  createContact,
  createUserProfile,
  fetchUserProfile,
  logActivity,
} from '../services/databaseService';
import { auth } from '../services/firebase';
import type { AdminRecord, AdminRole, UserProfile } from '../types/safety';
import { validateIndianPhone } from '../utils/validation';

export interface RegisterInput {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  city: string;
  district?: string;
  state: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelation?: string;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  authReady: boolean;
  isVerified: boolean;
  adminRecord: AdminRecord | null;
  adminRole: AdminRole | null;
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  canBootstrapPrimaryAdmin: boolean;
  setProfile: (profile: UserProfile | null) => void;
  refreshProfile: () => Promise<void>;
  refreshAdminRole: () => Promise<void>;
  refreshVerification: () => Promise<boolean>;
  signInWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (input: RegisterInput) => Promise<{ verificationSent: boolean }>;
  resendVerificationEmail: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [adminRecord, setAdminRecord] = useState<AdminRecord | null>(null);

  const ensureProfile = useCallback(async (firebaseUser: User): Promise<UserProfile | null> => {
    if (!firebaseUser.email) return null;
    try {
      const existing = await fetchUserProfile(firebaseUser.uid);
      if (existing) return existing;
      if (!firebaseUser.emailVerified) {
        return {
          uid: firebaseUser.uid,
          fullName: firebaseUser.displayName || 'ABHAYA User',
          email: firebaseUser.email,
          mobile: '',
          city: '',
          state: '',
          role: 'user',
          shareLocationInSos: true,
          includeMedicalInSos: true,
          autoSirenOnSos: false,
          defaultCheckinMinutes: 30,
          sosCountdownSeconds: 3,
        };
      }
      let pending: {
        fullName?: string;
        mobile?: string;
        city?: string;
        district?: string;
        state?: string;
        emergencyContactName?: string;
        emergencyContactPhone?: string;
        emergencyContactRelation?: string;
      } | null = null;
      try {
        const raw = sessionStorage.getItem(`abhaya_pending_profile_${firebaseUser.uid}`);
        if (raw) {
          pending = JSON.parse(raw);
          sessionStorage.removeItem(`abhaya_pending_profile_${firebaseUser.uid}`);
        }
      } catch {
        pending = null;
      }
      const created = await createUserProfile({
        uid: firebaseUser.uid,
        fullName: pending?.fullName || firebaseUser.displayName || firebaseUser.email.split('@')[0],
        email: firebaseUser.email,
        mobile: pending?.mobile,
        city: pending?.city,
        district: pending?.district,
        state: pending?.state,
      });
      if (pending?.emergencyContactName && pending?.emergencyContactPhone) {
        const checkedPhone = validateIndianPhone(pending.emergencyContactPhone, {
          allowEmergency112: false,
        });
        if (checkedPhone.valid) {
          const rel = pending.emergencyContactRelation || 'Family';
          const isFamily = /mother|father|sister|brother|spouse|partner|family|guardian/i.test(rel);
          await createContact(firebaseUser.uid, {
            name: pending.emergencyContactName,
            phone: checkedPhone.normalized,
            relationship: rel,
            email: '',
            isPrimary: true,
            priority: 1,
            slot: 1,
            contactType: isFamily ? 'family' : 'trusted_person',
            notes: 'Added during registration',
          }).catch(() => {});
        }
      }
      await logActivity(
        firebaseUser.uid,
        'account',
        'Account activated',
        'Cloud profile initialized for ABHAYA 2.0.'
      ).catch(() => {});
      return created;
    } catch {
      return {
        uid: firebaseUser.uid,
        fullName: firebaseUser.displayName || 'ABHAYA User',
        email: firebaseUser.email,
        mobile: '',
        city: '',
        state: '',
        role: 'user',
        shareLocationInSos: true,
        includeMedicalInSos: true,
        autoSirenOnSos: false,
        defaultCheckinMinutes: 30,
        sosCountdownSeconds: 3,
      };
    }
  }, []);

  const authSeqRef = useRef(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      const seq = ++authSeqRef.current;
      setUser(nextUser);
      setIsVerified(Boolean(nextUser?.emailVerified));
      if (nextUser) {
        const [loaded, loadedAdmin] = await Promise.all([
          ensureProfile(nextUser),
          nextUser.emailVerified ? fetchAdminRecord(nextUser.uid) : Promise.resolve(null),
        ]);
        if (seq !== authSeqRef.current) return;
        setProfile(loaded);
        setAdminRecord(loadedAdmin);
      } else {
        setProfile(null);
        setAdminRecord(null);
      }
      if (seq === authSeqRef.current) {
        setAuthReady(true);
      }
    });
    return () => {
      authSeqRef.current += 1;
      unsubscribe();
    };
  }, [ensureProfile]);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    const loaded = await ensureProfile(auth.currentUser);
    setProfile(loaded);
  }, [ensureProfile]);

  const refreshAdminRole = useCallback(async () => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) {
      setAdminRecord(null);
      return;
    }
    const loadedAdmin = await fetchAdminRecord(auth.currentUser.uid);
    setAdminRecord(loadedAdmin);
  }, []);

  const refreshVerification = useCallback(async () => {
    if (!auth.currentUser) return false;
    await reload(auth.currentUser);
    const verified = Boolean(auth.currentUser.emailVerified);
    if (verified) {
      // Refresh the ID token so Firestore Security Rules immediately receive email_verified == true
      await auth.currentUser.getIdToken(true);
    }
    setIsVerified(verified);
    setUser(auth.currentUser);
    if (verified) {
      const [loaded, loadedAdmin] = await Promise.all([
        ensureProfile(auth.currentUser),
        fetchAdminRecord(auth.currentUser.uid),
      ]);
      setProfile(loaded);
      setAdminRecord(loadedAdmin);
    }
    return verified;
  }, [ensureProfile]);

  const signInWithGoogle = useCallback(async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const credential = await signInWithPopup(auth, provider);
    const loaded = await ensureProfile(credential.user);
    setProfile(loaded);
  }, [ensureProfile]);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const registerWithEmail = useCallback(async (input: RegisterInput) => {
    const credential = await createUserWithEmailAndPassword(
      auth,
      input.email.trim(),
      input.password
    );
    await updateProfile(credential.user, {
      displayName: input.fullName.trim(),
    }).catch(() => {
      // Account was already created; displayName is also stored in Firestore profile once verified.
    });
    let verificationSent = false;
    try {
      await sendEmailVerification(credential.user);
      verificationSent = true;
    } catch {
      verificationSent = false;
    }

    // Store pending registration extras in sessionStorage until email is verified
    try {
      sessionStorage.setItem(
        `abhaya_pending_profile_${credential.user.uid}`,
        JSON.stringify({
          fullName: input.fullName.trim(),
          mobile: input.mobile.trim(),
          city: input.city.trim(),
          district: input.district?.trim() ?? '',
          state: input.state.trim(),
          emergencyContactName: input.emergencyContactName?.trim() ?? '',
          emergencyContactPhone: input.emergencyContactPhone?.trim() ?? '',
          emergencyContactRelation: input.emergencyContactRelation?.trim() ?? 'Family',
        })
      );
    } catch {
      // ignore storage errors
    }

    // If provider already verified (rare), sync immediately
    if (credential.user.emailVerified) {
      const created = await createUserProfile({
        uid: credential.user.uid,
        fullName: input.fullName,
        email: input.email,
        mobile: input.mobile,
        city: input.city,
        district: input.district,
        state: input.state,
      });
      setIsVerified(true);
      setProfile(created);
      if (input.emergencyContactName?.trim() && input.emergencyContactPhone?.trim()) {
        const checkedPhone = validateIndianPhone(input.emergencyContactPhone, {
          allowEmergency112: false,
        });
        if (checkedPhone.valid) {
          const rel = input.emergencyContactRelation?.trim() || 'Family';
          const isFamily = /mother|father|sister|brother|spouse|partner|family|guardian/i.test(rel);
          await createContact(credential.user.uid, {
            name: input.emergencyContactName.trim(),
            phone: checkedPhone.normalized,
            relationship: rel,
            email: '',
            isPrimary: true,
            priority: 1,
            slot: 1,
            contactType: isFamily ? 'family' : 'trusted_person',
            notes: 'Added during registration',
          }).catch(() => {});
        }
      }
    }

    return { verificationSent };
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const logout = useCallback(async () => {
    const currentUid = auth.currentUser?.uid;
    await signOut(auth);
    if (currentUid) {
      try {
        sessionStorage.removeItem(`abhaya_pending_profile_${currentUid}`);
      } catch {
        // ignore storage errors
      }
    }
    try {
      const preservedLang = localStorage.getItem('abhaya2_preferred_language');
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (
          key &&
          key !== 'abhaya2_preferred_language' &&
          (key === 'abhaya2_last_known_location' ||
            key === 'abhaya2_guardian_messages' ||
            key.startsWith('abhaya2_sos_attempts_') ||
            key.startsWith('abhaya2_local_'))
        ) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
      if (preservedLang) {
        localStorage.setItem('abhaya2_preferred_language', preservedLang);
      }
    } catch {
      // ignore storage errors
    }
    setProfile(null);
    setAdminRecord(null);
  }, []);

  const normalizedEmail = user?.email?.trim().toLowerCase() ?? '';
  const isBootstrappedPrimary = Boolean(user && isVerified && normalizedEmail === PRIMARY_ADMIN_EMAIL);
  const canBootstrapPrimaryAdmin = isBootstrappedPrimary && adminRecord?.status !== 'active';
  const adminRole: AdminRole | null =
    isVerified && adminRecord?.status === 'active'
      ? adminRecord.role
      : isBootstrappedPrimary
        ? 'primary_admin'
        : null;
  const isPrimaryAdmin = adminRole === 'primary_admin';
  const isAdmin = adminRole === 'primary_admin' || adminRole === 'replacement_tech_admin';

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      authReady,
      isVerified,
      adminRecord,
      adminRole,
      isAdmin,
      isPrimaryAdmin,
      canBootstrapPrimaryAdmin,
      setProfile,
      refreshProfile,
      refreshAdminRole,
      refreshVerification,
      signInWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resendVerificationEmail,
      requestPasswordReset,
      logout,
    }),
    [
      user,
      profile,
      authReady,
      isVerified,
      adminRecord,
      adminRole,
      isAdmin,
      isPrimaryAdmin,
      canBootstrapPrimaryAdmin,
      refreshProfile,
      refreshAdminRole,
      refreshVerification,
      signInWithGoogle,
      loginWithEmail,
      registerWithEmail,
      resendVerificationEmail,
      requestPasswordReset,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
