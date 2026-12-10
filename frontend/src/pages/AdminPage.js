import React, { useState, useEffect, useCallback } from 'react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ConfirmModal from '../components/ConfirmModal';

export default function AdminPage() {
  const { user: currentUser } = useAuth();
  const { addToast } = useToast();

  const [tab, setTab] = useState('users');

  // Users state
  const [users, setUsers] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [usersLoading, setUsersLoading] = useState(true);

  // Audit logs state
  const [logs, setLogs] = useState([]);
  const [logsPagination, setLogsPagination] = useState({ page: 1, pages: 1, total: 0 });
  const [logsPage, setLogsPage] = useState(1);
  const [logActionFilter, setLogActionFilter] = useState('');
  const [logSearch, setLogSearch] = useState('');
  const [logsLoading, setLogsLoading] = useState(false);

  // Confirm modal state
  const [modalState, setModalState] = useState({ open: false });

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const params = {};
      if (userSearch.trim()) params.search = userSearch.trim();
      if (userRoleFilter) params.role = userRoleFilter;
      const res = await api.get('/admin/users', { params });
      setUsers(res.data.data || []);
    } catch {
      // Handled by interceptor
    } finally {
      setUsersLoading(false);
    }
  }, [userSearch, userRoleFilter]);

  const loadAuditLogs = useCallback(async () => {
    setLogsLoading(true);
    try {
      const params = { page: logsPage, limit: 20 };
      if (logActionFilter) params.action = logActionFilter;
      if (logSearch.trim()) params.search = logSearch.trim();
      const res = await api.get('/admin/audit-logs', { params });
      setLogs(res.data.data || []);
      setLogsPagination(res.data.pagination || { page: 1, pages: 1, total: 0 });
    } catch {
      // Handled by interceptor
    } finally {
      setLogsLoading(false);
    }
  }, [logsPage, logActionFilter, logSearch]);

  useEffect(() => {
    if (tab === 'users') loadUsers();
    if (tab === 'audit') loadAuditLogs();
  }, [tab, loadUsers, loadAuditLogs]);

  const requestRoleChange = (targetUser, newRole) => {
    if (targetUser.role === newRole) return;
    setModalState({
      open: true,
      title: 'Изменение роли пользователя',
      message: `Назначить пользователю «${targetUser.username}» роль «${newRole}» вместо «${targetUser.role}»?`,
      confirmText: 'Изменить роль',
      danger: false,
      onConfirm: async () => {
        try {
          await api.put(`/admin/users/${targetUser.id}/role`, { role: newRole });
          addToast('success', `Роль пользователя ${targetUser.username} изменена на ${newRole}.`);
          loadUsers();
        } finally {
          setModalState({ open: false });
        }
      },
    });
  };

  const requestStatusToggle = (targetUser) => {
    const nextActive = !targetUser.isActive;
    setModalState({
      open: true,
      title: nextActive ? 'Разблокировка пользователя' : 'Блокировка пользователя',
      message: nextActive
        ? `Разблокировать учётную запись «${targetUser.username}»?`
        : `Заблокировать учётную запись «${targetUser.username}»? Все его активные сессии будут немедленно отозваны.`,
      confirmText: nextActive ? 'Разблокировать' : 'Заблокировать',
      danger: !nextActive,
      onConfirm: async () => {
        try {
          await api.put(`/admin/users/${targetUser.id}/status`, { isActive: nextActive });
          addToast('success', `Статус пользователя ${targetUser.username} обновлён.`);
          loadUsers();
        } finally {
          setModalState({ open: false });
        }
      },
    });
  };

  const requestUserDelete = (targetUser) => {
    setModalState({
      open: true,
      title: 'Удаление пользователя',
      message: `Безвозвратно удалить учётную запись «${targetUser.username}»?`,
      confirmText: 'Удалить',
      danger: true,
      onConfirm: async () => {
        try {
          await api.delete(`/admin/users/${targetUser.id}`);
          addToast('success', `Пользователь ${targetUser.username} удалён.`);
          loadUsers();
        } finally {
          setModalState({ open: false });
        }
      },
    });
  };

  return (
    <div className="card">
      <h2 className="card-title" style={{ marginBottom: 14 }}>
        Панель администратора безопасности
      </h2>

      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'users' ? 'active' : ''}`}
          onClick={() => setTab('users')}
        >
          Пользователи и роли (RBAC)
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'audit' ? 'active' : ''}`}
          onClick={() => setTab('audit')}
        >
          Журнал аудита (audit_logs)
        </button>
      </div>

      {tab === 'users' && (
        <>
          <div className="filters-bar">
            <input
              className="input search-input"
              placeholder="Поиск по логину, email, ФИО..."
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
            />
            <select
              className="select"
              value={userRoleFilter}
              onChange={(e) => setUserRoleFilter(e.target.value)}
            >
              <option value="">Все роли</option>
              <option value="user">user</option>
              <option value="analyst">analyst</option>
              <option value="admin">admin</option>
            </select>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Логин / Email</th>
                  <th>ФИО</th>
                  <th>Роль</th>
                  <th>Статус</th>
                  <th>Действия</th>
                </tr>
              </thead>
              <tbody>
                {usersLoading ? (
                  <tr>
                    <td colSpan="6" style={{ textAlign: 'center', padding: 20 }}>
                      Загрузка пользователей...
                    </td>
                  </tr>
                ) : (
                  users.map((u) => {
                    const isSelf = u.id === currentUser.id;
                    return (
                      <tr key={u.id}>
                        <td>#{u.id}</td>
                        <td>
                          <strong>{u.username}</strong>
                          <div style={{ fontSize: 12, color: '#64748b' }}>{u.email}</div>
                        </td>
                        <td>{u.fullName}</td>
                        <td>
                          <select
                            className="select"
                            style={{ padding: '4px 8px', width: 'auto' }}
                            value={u.role}
                            disabled={isSelf}
                            onChange={(e) => requestRoleChange(u, e.target.value)}
                          >
                            <option value="user">user</option>
                            <option value="analyst">analyst</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                        <td>
                          <span className={`badge ${u.isActive ? 'badge-low' : 'badge-high'}`}>
                            {u.isActive ? 'Активен' : 'Заблокирован'}
                          </span>
                        </td>
                        <td>
                          {isSelf ? (
                            <span style={{ fontSize: 12, color: '#64748b' }}>Текущая сессия</span>
                          ) : (
                            <div className="actions-cell">
                              <button
                                type="button"
                                className="btn btn-sm btn-secondary"
                                onClick={() => requestStatusToggle(u)}
                              >
                                {u.isActive ? 'Заблокировать' : 'Разблокировать'}
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                onClick={() => requestUserDelete(u)}
                              >
                                Удалить
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'audit' && (
        <>
          <div className="filters-bar">
            <input
              className="input search-input"
              placeholder="Поиск по пользователю, событию, деталям..."
              value={logSearch}
              onChange={(e) => {
                setLogSearch(e.target.value);
                setLogsPage(1);
              }}
            />
            <select
              className="select"
              value={logActionFilter}
              onChange={(e) => {
                setLogActionFilter(e.target.value);
                setLogsPage(1);
              }}
            >
              <option value="">Все события</option>
              <option value="AUTH_LOGIN_SUCCESS">AUTH_LOGIN_SUCCESS</option>
              <option value="AUTH_LOGIN_FAILED">AUTH_LOGIN_FAILED</option>
              <option value="AUTH_REGISTER">AUTH_REGISTER</option>
              <option value="AUTH_UNAUTHORIZED">AUTH_UNAUTHORIZED</option>
              <option value="ACCESS_DENIED">ACCESS_DENIED</option>
              <option value="SECURITY_XSS_ATTEMPT">SECURITY_XSS_ATTEMPT</option>
              <option value="INCIDENT_CREATE">INCIDENT_CREATE</option>
              <option value="INCIDENT_UPDATE">INCIDENT_UPDATE</option>
              <option value="INCIDENT_DELETE">INCIDENT_DELETE</option>
              <option value="USER_ROLE_CHANGE">USER_ROLE_CHANGE</option>
              <option value="USER_STATUS_CHANGE">USER_STATUS_CHANGE</option>
            </select>
            <button type="button" className="btn btn-sm btn-outline" onClick={loadAuditLogs}>
              Обновить
            </button>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Время</th>
                  <th>Пользователь</th>
                  <th>Событие</th>
                  <th>Ресурс</th>
                  <th>HTTP</th>
                  <th>IP</th>
                  <th>Детали</th>
                </tr>
              </thead>
              <tbody>
                {logsLoading ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: 20 }}>
                      Загрузка журнала аудита...
                    </td>
                  </tr>
                ) : logs.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: 20, color: '#64748b' }}>
                      Записи аудита не найдены
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => {
                    const isDanger = log.statusCode >= 400;
                    return (
                      <tr key={log.id} className={isDanger ? 'row-overdue' : ''}>
                        <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                          {new Date(log.createdAt).toLocaleString('ru-RU')}
                        </td>
                        <td>{log.username}</td>
                        <td>
                          <code style={{ fontSize: 12, fontWeight: 700 }}>{log.action}</code>
                        </td>
                        <td style={{ fontSize: 12.5 }}>
                          {log.resource}
                          {log.resourceId ? ` #${log.resourceId}` : ''}
                        </td>
                        <td>
                          <span className={`badge ${isDanger ? 'badge-high' : 'badge-low'}`}>
                            {log.statusCode}
                          </span>
                        </td>
                        <td style={{ fontSize: 12 }}>{log.ipAddress || '—'}</td>
                        <td style={{ fontSize: 12, maxWidth: 260, wordBreak: 'break-word' }}>
                          {log.details || '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="pagination">
            <div style={{ fontSize: 13, color: '#475569' }}>
              Страница <strong>{logsPagination.page}</strong> из <strong>{logsPagination.pages}</strong> (событий:{' '}
              {logsPagination.total})
            </div>
            <div className="pagination-controls">
              <button
                type="button"
                className="btn btn-sm btn-outline"
                disabled={logsPage <= 1}
                onClick={() => setLogsPage((p) => Math.max(1, p - 1))}
              >
                ← Назад
              </button>
              <button
                type="button"
                className="btn btn-sm btn-outline"
                disabled={logsPage >= logsPagination.pages}
                onClick={() => setLogsPage((p) => Math.min(logsPagination.pages, p + 1))}
              >
                Вперёд →
              </button>
            </div>
          </div>
        </>
      )}

      <ConfirmModal
        open={Boolean(modalState.open)}
        title={modalState.title}
        message={modalState.message}
        confirmText={modalState.confirmText}
        danger={modalState.danger}
        onConfirm={modalState.onConfirm}
        onCancel={() => setModalState({ open: false })}
      />
    </div>
  );
}
