import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api, {
  saveSession,
  clearSession,
  getAccessToken,
  getRefreshToken,
  getStoredUser,
} from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    if (!getAccessToken()) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.user);
      saveSession({ user: res.data.user });
    } catch {
      clearSession();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = async (loginValue, password) => {
    const res = await api.post('/auth/login', { login: loginValue, password });
    saveSession(res.data);
    setUser(res.data.user);
    return res.data.user;
  };

  const register = async ({ username, email, fullName, password }) => {
    const res = await api.post('/auth/register', { username, email, fullName, password });
    saveSession(res.data);
    setUser(res.data.user);
    return res.data.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout', { refreshToken: getRefreshToken() });
    } catch {
      // Ignore logout transport errors
    } finally {
      clearSession();
      setUser(null);
    }
  };

  const role = user ? user.role : null;

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        loading,
        isAuthenticated: Boolean(user && getAccessToken()),
        isAdmin: role === 'admin',
        isAnalyst: role === 'analyst',
        canManageIncidents: role === 'analyst' || role === 'admin',
        login,
        register,
        logout,
        refreshProfile,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
