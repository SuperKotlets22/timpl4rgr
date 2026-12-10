import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function LoginPage() {
  const { login } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state && location.state.from && location.state.from.pathname) || '/dashboard';

  const [loginValue, setLoginValue] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(loginValue.trim(), password);
      addToast('success', `Добро пожаловать, ${user.fullName}!`);
      navigate(from, { replace: true });
    } catch (err) {
      const msg =
        (err.response && err.response.data && err.response.data.error && err.response.data.error.message) ||
        'Не удалось выполнить вход. Проверьте введённые данные.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <div style={{ textAlign: 'center', marginBottom: 14 }}>
          <img
            src="/spiderman.png"
            alt="SecOps"
            style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 14, boxShadow: '0 4px 12px rgba(0,0,0,0.2)' }}
          />
        </div>
        <h1 className="auth-title" style={{ textAlign: 'center' }}>
          SecOps Portal
        </h1>
        <p className="auth-subtitle" style={{ textAlign: 'center' }}>
          Система учёта и реагирования на инциденты ИБ
        </p>

        {error && <div className="alert-banner alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="login">Логин или Email</label>
            <input
              id="login"
              className="input"
              type="text"
              placeholder="admin или admin@secops.local"
              value={loginValue}
              onChange={(e) => setLoginValue(e.target.value)}
              autoComplete="username"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Пароль</label>
            <input
              id="password"
              className="input"
              type="password"
              placeholder="Введите пароль"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
            {submitting ? 'Проверка...' : 'Войти в систему'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: 16, fontSize: 14 }}>
          Нет учётной записи? <Link to="/register">Зарегистрироваться</Link>
        </p>

        <div className="demo-box">
          <strong>Демо-аккаунты (RBAC):</strong>
          <br />• Администратор: <code>admin</code> / <code>Admin@1234</code>
          <br />• Специалист ИБ: <code>analyst</code> / <code>Analyst@1234</code>
          <br />• Пользователь: <code>user</code> / <code>User@1234</code>
        </div>
      </div>
    </div>
  );
}
