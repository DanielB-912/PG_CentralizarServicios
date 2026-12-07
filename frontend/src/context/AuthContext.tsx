import { createContext, useState, useEffect, type ReactNode } from 'react';
import axios from 'axios';

interface User {
  id: string;
  id_usuario?: number;
  email: string;
  rol: 'ADMINISTRADOR' | 'PRESTADOR_TECNICO' | 'CLIENTE';
  nombres: string;
  apellidos: string;
  telefono?: string;
  foto_url?: string;
  estado_activo?: number | boolean;
  prestador?: {
    id_prestador?: number;
    especialidad?: string;
    zona_cobertura?: string;
    macrodistrito?: string;
    lat_cobertura?: number;
    lng_cobertura?: number;
    radio_cobertura?: number;
    saldo?: number;
    estado_activo?: number | boolean;
  };
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (token: string, user: User) => void;
  logout: () => void;
  updateUser: (partialUser: Partial<User>) => void;
  refreshUser: () => Promise<void>;
  isAuthenticated: boolean;
}

export const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [token, setToken] = useState<string | null>(() => {
    const storedToken = sessionStorage.getItem('token');
    if (storedToken) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${storedToken}`;
    }
    return storedToken;
  });

  const [user, setUser] = useState<User | null>(() => {
    const storedUser = sessionStorage.getItem('user');
    if (!storedUser) return null;
    try {
      return JSON.parse(storedUser);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    } else {
      delete axios.defaults.headers.common['Authorization'];
    }
  }, [token]);

  const login = (newToken: string, newUser: User) => {
    setToken(newToken);
    setUser(newUser);
    sessionStorage.setItem('token', newToken);
    sessionStorage.setItem('user', JSON.stringify(newUser));
    axios.defaults.headers.common['Authorization'] = `Bearer ${newToken}`;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
    delete axios.defaults.headers.common['Authorization'];
  };

  const updateUser = (partialUser: Partial<User>) => {
    setUser(prev => {
      if (!prev) return prev;
      const updatedUser = { ...prev, ...partialUser };
      sessionStorage.setItem('user', JSON.stringify(updatedUser));
      return updatedUser;
    });
  };

  const refreshUser = async () => {
    const currentToken = token || sessionStorage.getItem('token');
    if (!currentToken) return;
    try {
      const storedUser = sessionStorage.getItem('user');
      const currentUser = storedUser ? JSON.parse(storedUser) : user;
      if (currentUser?.rol === 'PRESTADOR_TECNICO') {
        const [saldoRes, prestadorRes] = await Promise.all([
          axios.get('/api/monedero/saldo', { headers: { Authorization: `Bearer ${currentToken}` } }).catch(() => null),
          axios.get('/api/prestadores/me', { headers: { Authorization: `Bearer ${currentToken}` } }).catch(() => null)
        ]);
        const newSaldo = saldoRes?.data?.saldo !== undefined ? Number(saldoRes.data.saldo) : currentUser?.prestador?.saldo;
        const prestadorData = prestadorRes?.data || {};
        const nextEstadoUsuario = prestadorData.usuario_estado_activo !== undefined
          ? prestadorData.usuario_estado_activo
          : currentUser?.estado_activo;
        const updated = {
          ...currentUser,
          estado_activo: nextEstadoUsuario,
          prestador: {
            ...currentUser?.prestador,
            ...prestadorData,
            saldo: newSaldo
          }
        };
        setUser(updated);
        sessionStorage.setItem('user', JSON.stringify(updated));
      }
    } catch (e) {
      console.error('Error al refrescar usuario:', e);
    }
  };

  return (
    <AuthContext.Provider value={{ user, token, login, logout, updateUser, refreshUser, isAuthenticated: !!token }}>
      {children}
    </AuthContext.Provider>
  );
};
