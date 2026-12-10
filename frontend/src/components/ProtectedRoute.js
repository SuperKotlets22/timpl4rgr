import React from 'react';
import { Navigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function ProtectedRoute({ children, roles = null }) {
  const { isAuthenticated, user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="container">
        <div className="card">Проверка сессии безопасности...</div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="container">
        <div className="card" style={{ borderLeft: '4px solid #dc2626' }}>
          <h2 style={{ marginTop: 0, color: '#991b1b' }}>403 — Доступ запрещён</h2>
          <p>
            Ваша роль (<strong>{user.role}</strong>) не имеет прав для просмотра данного раздела.
          </p>
          <Link to="/dashboard" className="btn btn-primary">
            Вернуться на главную
          </Link>
        </div>
      </div>
    );
  }

  return children;
}
