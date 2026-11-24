import { createContext, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem('pb_user');
    return raw ? JSON.parse(raw) : null;
  });

  useEffect(() => {
    function handleSessionExpired() {
      setUser(null);
    }
    window.addEventListener('pulseboard:session-expired', handleSessionExpired);
    return () => window.removeEventListener('pulseboard:session-expired', handleSessionExpired);
  }, []);

  function acceptSession(data) {
    localStorage.setItem('pb_token', data.token);
    localStorage.setItem('pb_user', JSON.stringify(data.user));
    setUser(data.user);
  }

  async function login(email, password) {
    const { data } = await api.post('/auth/login', { email, password });
    acceptSession(data);
  }

  async function register(name, email, password) {
    const { data } = await api.post('/auth/register', { name, email, password });
    acceptSession(data);
  }

  async function loginWithGoogle(credential) {
    const { data } = await api.post('/auth/google', { credential });
    acceptSession(data);
  }

  async function forgotPassword(email) {
    const { data } = await api.post('/auth/forgot-password', { email });
    return data;
  }

  async function resetPassword(token, password) {
    const { data } = await api.post('/auth/reset-password', { token, password });
    return data;
  }

  function logout() {
    localStorage.removeItem('pb_token');
    localStorage.removeItem('pb_user');
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, login, register, loginWithGoogle, forgotPassword, resetPassword, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
