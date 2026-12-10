import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase';
import { apiRequest } from '../lib/api';
import type { UserProfile, UserRole } from '../types/skillforge';

// In-memory only OAuth access token cache (never stored in localStorage/sessionStorage)
let cachedWorkspaceToken: string | null = null;

interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  workspaceToken: string | null;
  loading: boolean;
  authError: string | null;
  signIn: () => Promise<void>;
  connectWorkspace: () => Promise<string | null>;
  clearWorkspaceToken: () => void;
  signOut: () => Promise<void>;
  getToken: () => Promise<string>;
  updateProfile: (updates: {
    role?: UserRole;
    studentId?: string;
    displayName?: string;
    batch?: string;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(cachedWorkspaceToken);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const syncUserProfile = useCallback(async (user: User) => {
    try {
      setAuthError(null);
      const token = await user.getIdToken();
      const data = await apiRequest<{ user: UserProfile }>('/api/me', token);
      setProfile(data.user);
    } catch (err: any) {
      console.error('Failed to sync profile:', err);
      setAuthError(err.message || 'Unable to connect to SkillForge workspace.');
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await syncUserProfile(user);
      } else {
        cachedWorkspaceToken = null;
        setWorkspaceToken(null);
        setProfile(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [syncUserProfile]);

  const signIn = async () => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedWorkspaceToken = credential.accessToken;
        setWorkspaceToken(credential.accessToken);
      }
    } catch (err: any) {
      setAuthError(err.message || 'Google sign-in was cancelled or blocked.');
    }
  };

  const connectWorkspace = async (): Promise<string | null> => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = credential?.accessToken || null;
      cachedWorkspaceToken = accessToken;
      setWorkspaceToken(accessToken);
      return accessToken;
    } catch (err: any) {
      setAuthError(err.message || 'Unable to grant Google Workspace permissions.');
      return null;
    }
  };

  const clearWorkspaceToken = () => {
    cachedWorkspaceToken = null;
    setWorkspaceToken(null);
  };

  const signOut = async () => {
    cachedWorkspaceToken = null;
    setWorkspaceToken(null);
    await firebaseSignOut(auth);
    setProfile(null);
  };

  const getToken = async () => {
    if (!firebaseUser) {
      throw new Error('Authentication required.');
    }
    return firebaseUser.getIdToken();
  };

  const updateProfile = async (updates: {
    role?: UserRole;
    studentId?: string;
    displayName?: string;
    batch?: string;
  }) => {
    const token = await getToken();
    const res = await apiRequest<{ user: UserProfile }>('/api/me/profile', token, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    setProfile(res.user);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        workspaceToken,
        loading,
        authError,
        signIn,
        connectWorkspace,
        clearWorkspaceToken,
        signOut,
        getToken,
        updateProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
