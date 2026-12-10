import React, { useState } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const ROLE_DESCRIPTIONS = {
  user: 'Просмотр своих заявок, создание новых инцидентов, комментирование собственных заявок.',
  analyst:
    'Просмотр всех инцидентов, обработка и изменение статусов, назначение ответственных, удаление записей, выгрузка актов ГОСТ.',
  admin:
    'Полный доступ: управление пользователями и ролями, блокировка аккаунтов, просмотр журнала аудита безопасности (audit_logs) и все права специалиста ИБ.',
};

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const { addToast } = useToast();

  const [fullName, setFullName] = useState(user.fullName || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleUpdateProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = { fullName: fullName.trim() };
      if (newPassword) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword;
      }
      const res = await api.put('/auth/me', payload);
      setUser(res.data.user);
      setCurrentPassword('');
      setNewPassword('');
      addToast('success', 'Профиль успешно обновлён.');
    } catch (err) {
      const msg =
        (err.response && err.response.data && err.response.data.error && err.response.data.error.message) ||
        'Не удалось обновить профиль.';
      addToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="form-grid" style={{ maxWidth: 920, margin: '0 auto' }}>
      <div className="card">
        <h2 className="card-title" style={{ marginBottom: 14 }}>
          Личный кабинет
        </h2>
        <p>
          <strong>Логин:</strong> {user.username}
        </p>
        <p>
          <strong>Email:</strong> {user.email}
        </p>
        <p>
          <strong>Роль доступа:</strong>{' '}
          <span className={`badge badge-role-${user.role}`}>{user.role}</span>
        </p>
        <p style={{ fontSize: 13.5, color: '#475569' }}>{ROLE_DESCRIPTIONS[user.role]}</p>
        <p style={{ fontSize: 13, color: '#64748b' }}>
          Дата регистрации: {user.createdAt ? new Date(user.createdAt).toLocaleString('ru-RU') : '—'}
        </p>
      </div>

      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 14 }}>
          Настройки и смена пароля
        </h3>
        <form onSubmit={handleUpdateProfile}>
          <div className="form-group">
            <label htmlFor="fullName">ФИО</label>
            <input
              id="fullName"
              className="input"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
            />
          </div>

          <hr style={{ border: 0, borderTop: '1px solid #e2e8f0', margin: '16px 0' }} />

          <div className="form-group">
            <label htmlFor="currentPassword">Текущий пароль (для смены пароля)</label>
            <input
              id="currentPassword"
              type="password"
              className="input"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="newPassword">Новый пароль (мин. 8 символов, A-z, 0-9, спецсимвол)</label>
            <input
              id="newPassword"
              type="password"
              className="input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Сохранение...' : 'Сохранить изменения'}
          </button>
        </form>
      </div>
    </div>
  );
}
