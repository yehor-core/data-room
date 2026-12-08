import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { authClient } from '../lib/authClient';
import { toast } from '../lib/toast';
import { SUCCESS_MESSAGES } from '../lib/errorMessages';
import { User } from '../types';
import { useSessionData } from '../data/session';

interface AuthContextType {
  user: User | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Set while the browser is away at Google, so the app greets the user once when they come back signed in.
const SIGN_IN_PENDING = 'sign_in_pending';

const siteUrl = () => process.env.REACT_APP_SITE_URL || window.location.origin;

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // The profile of the user it was loaded for, so a different user never sees it.
  const [profile, setProfile] = useState<{ of: string; user: User | null } | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const { sessionChanged, fetchProfile } = useSessionData();
  // Better Auth asks the backend for the session when the app starts, and again when the tab regains focus or the
  // session changes in another tab. The profile is loaded only when the signed-in user changes.
  const { data: session, isPending, refetch } = authClient.useSession();
  const sessionUserId = session?.user.id ?? null;

  useEffect(() => {
    if (isPending) return;
    sessionChanged(sessionUserId !== null);
    if (!sessionUserId) return;

    let current = true;
    fetchProfile().then(
      (user) => current && setProfile({ of: sessionUserId, user }),
      () => current && setProfile({ of: sessionUserId, user: null }),
    );

    if (sessionStorage.getItem(SIGN_IN_PENDING)) {
      sessionStorage.removeItem(SIGN_IN_PENDING);
      toast.success(SUCCESS_MESSAGES.LOGIN_SUCCESS);
    }

    return () => {
      current = false;
    };
  }, [isPending, sessionUserId, sessionChanged, fetchProfile]);

  const profileLoaded = sessionUserId !== null && profile?.of === sessionUserId;
  const user = profileLoaded ? profile.user : null;
  const loading = isPending || (sessionUserId !== null && (!profileLoaded || signingOut));

  const signInWithGoogle = async () => {
    sessionStorage.setItem(SIGN_IN_PENDING, 'true');
    // On success the client sends the browser to Google, which returns it to the backend and then to the site.
    const { error } = await authClient.signIn.social({
      provider: 'google',
      callbackURL: siteUrl(),
      errorCallbackURL: `${siteUrl()}/login`,
    });
    if (error) {
      sessionStorage.removeItem(SIGN_IN_PENDING);
      throw new Error(error.message || error.statusText);
    }
  };

  // Loading lasts until the session has been fetched again and found gone, so the screen never shows a stale user.
  const signOut = async () => {
    setSigningOut(true);
    try {
      const { error } = await authClient.signOut();
      if (error) throw new Error(error.message || error.statusText);
      await refetch();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <AuthContext.Provider value={{ user, signInWithGoogle, signOut, loading }}>
      {children}
    </AuthContext.Provider>
  );
};
