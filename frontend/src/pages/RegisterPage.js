import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function RegisterPage() {
  const { register } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    username: '',
    email: '',
    fullName: '',
    password: '',
    confirmPassword: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const rules = {
    length: form.password.length >= 8,
    upper: /[A-ZА-ЯЁ]/.test(form.password),
    lower: /[a-zа-яё]/.test(form.password),
    digit: /\d/.test(form.password),
    special: /[^A-Za-zА-Яа-яЁё0-9]/.test(form.password),
  };

  const handleChange = (e) => {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password !== form.confirmPassword) {
      setError('Пароли не совпадают.');
      return;
    }
    setSubmitting(true);
    try {
      await register({
        username: form.username.trim(),
        email: form.email.trim(),
        fullName: form.fullName.trim(),
        password: form.password,
      });
      addToast('success', 'Регистрация выполнена! Вам назначена роль «Пользователь».');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg =
        (err.response && err.response.data && err.response.data.error && err.response.data.error.message) ||
        'Ошибка при регистрации.';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-wrapper">
      <div className="auth-card">
        <h1 className="auth-title">Регистрация</h1>
        <p className="auth-subtitle">Создание учётной записи пользователя SecOps Portal</p>

        {error && <div className="alert-banner alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="username">Логин (латиница)</label>
            <input
              id="username"
              name="username"
              className="input"
              value={form.username}
              onChange={handleChange}
              placeholder="ivanov_i"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              name="email"
              type="email"
              className="input"
              value={form.email}
              onChange={handleChange}
              placeholder="ivanov@company.ru"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="fullName">ФИО</label>
            <input
              id="fullName"
              name="fullName"
              className="input"
              value={form.fullName}
              onChange={handleChange}
              placeholder="Иванов Иван Иванович"
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Пароль</label>
            <input
              id="password"
              name="password"
              type="password"
              className="input"
              value={form.password}
              onChange={handleChange}
              placeholder="Минимум 8 символов"
              required
            />
            <ul className="password-rules">
              <li className={rules.length ? 'rule-ok' : 'rule-fail'}>
                {rules.length ? '✓' : '•'} От 8 символов
              </li>
              <li className={rules.upper ? 'rule-ok' : 'rule-fail'}>
                {rules.upper ? '✓' : '•'} Заглавная буква
              </li>
              <li className={rules.lower ? 'rule-ok' : 'rule-fail'}>
                {rules.lower ? '✓' : '•'} Строчная буква
              </li>
              <li className={rules.digit ? 'rule-ok' : 'rule-fail'}>
                {rules.digit ? '✓' : '•'} Цифра
              </li>
              <li className={rules.special ? 'rule-ok' : 'rule-fail'}>
                {rules.special ? '✓' : '•'} Спецсимвол (!@#$)
              </li>
            </ul>
          </div>

          <div className="form-group">
            <label htmlFor="confirmPassword">Повторите пароль</label>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              className="input"
              value={form.confirmPassword}
              onChange={handleChange}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
            {submitting ? 'Создание...' : 'Зарегистрироваться'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: 16, fontSize: 14 }}>
          Уже есть аккаунт? <Link to="/login">Войти</Link>
        </p>
      </div>
    </div>
  );
}
