import React from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const ROLE_LABELS = {
  admin: 'Администратор',
  analyst: 'Специалист ИБ',
  user: 'Пользователь',
};

export default function Layout({ children }) {
  const { user, isAdmin, logout } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    addToast('info', 'Вы вышли из системы.');
    navigate('/login');
  };

  return (
    <>
      <header className="navbar">
        <Link to="/dashboard" className="navbar-brand">
          <span>🛡️</span>
          <span>SecOps Portal</span>
        </Link>

        <nav className="navbar-links">
          <NavLink to="/dashboard" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            Дашборд
          </NavLink>
          <NavLink to="/incidents" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            {user && user.role === 'user' ? 'Мои заявки' : 'Инциденты'}
          </NavLink>
          <NavLink to="/incidents/new" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            + Сообщить
          </NavLink>
          {isAdmin && (
            <NavLink to="/admin" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              Администрирование
            </NavLink>
          )}
          <NavLink to="/profile" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
            Профиль
          </NavLink>
          <a href="/api/docs" target="_blank" rel="noreferrer" className="nav-link">
            Swagger API ↗
          </a>
        </nav>

        <div className="navbar-user">
          {user && (
            <>
              <span className={`badge badge-role-${user.role}`}>
                {ROLE_LABELS[user.role] || user.role}
              </span>
              <span style={{ color: '#e2e8f0' }}>{user.username}</span>
              <button type="button" className="btn btn-sm btn-secondary" onClick={handleLogout}>
                Выход
              </button>
            </>
          )}
        </div>
      </header>

      <main className="container">{children}</main>
    </>
  );
}
