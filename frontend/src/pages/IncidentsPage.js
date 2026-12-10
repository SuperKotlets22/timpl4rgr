import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ConfirmModal from '../components/ConfirmModal';
import { generateGostActPDF } from '../utils/pdfExport';

function getStatusBadgeClass(status) {
  if (status === 'Открыт') return 'badge badge-status-open';
  if (status === 'В работе') return 'badge badge-status-progress';
  if (status === 'Решен' || status === 'Закрыт') return 'badge badge-status-resolved';
  return 'badge badge-status-other';
}

export default function IncidentsPage() {
  const { user, canManageIncidents } = useAuth();
  const { addToast } = useToast();

  const [incidents, setIncidents] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortBy, setSortBy] = useState('id');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadIncidents = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page,
        limit: 10,
        sortBy,
        sortOrder,
      };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      if (levelFilter) params.level = levelFilter;
      if (categoryFilter) params.category = categoryFilter;
      if (overdueOnly) params.overdue = 'true';

      const res = await api.get('/incidents', { params });
      setIncidents(res.data.data || []);
      setPagination(res.data.pagination || { page: 1, limit: 10, total: 0, pages: 1 });
    } catch {
      // Handled globally by Axios interceptor
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, levelFilter, categoryFilter, overdueOnly, sortBy, sortOrder]);

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/incidents/${deleteTarget.id}`);
      addToast('success', `Инцидент #${deleteTarget.id} удалён.`);
      setDeleteTarget(null);
      loadIncidents();
    } catch {
      setDeleteTarget(null);
    }
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('');
    setLevelFilter('');
    setCategoryFilter('');
    setOverdueOnly(false);
    setSortBy('id');
    setSortOrder('desc');
    setPage(1);
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">
            {user.role === 'user' ? 'Мои заявки об инцидентах' : 'Журнал инцидентов безопасности'}
          </h2>
          <div style={{ fontSize: 13, color: '#64748b' }}>
            Найдено записей: <strong>{pagination.total}</strong>
          </div>
        </div>
        <Link to="/incidents/new" className="btn btn-primary">
          + Зарегистрировать инцидент
        </Link>
      </div>

      {/* Filters & Search */}
      <div className="filters-bar">
        <input
          className="input search-input"
          placeholder="Поиск по заголовку, объекту, активу, типу..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />

        <select
          className="select"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Все категории</option>
          <option value="Информационная безопасность">Информационная безопасность</option>
          <option value="Сетевая безопасность">Сетевая безопасность</option>
          <option value="Контроль доступа">Контроль доступа</option>
          <option value="Физическая безопасность">Физическая безопасность</option>
        </select>

        <select
          className="select"
          value={levelFilter}
          onChange={(e) => {
            setLevelFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Любой уровень</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>

        <select
          className="select"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">Все статусы</option>
          <option value="Открыт">Открыт</option>
          <option value="В работе">В работе</option>
          <option value="Решен">Решен</option>
          <option value="Ложная тревога">Ложная тревога</option>
          <option value="Закрыт">Закрыт</option>
        </select>

        <select
          className="select"
          value={`${sortBy}:${sortOrder}`}
          onChange={(e) => {
            const [col, ord] = e.target.value.split(':');
            setSortBy(col);
            setSortOrder(ord);
            setPage(1);
          }}
        >
          <option value="id:desc">Сначала новые (ID ↓)</option>
          <option value="date:desc">По дате (новые)</option>
          <option value="date:asc">По дате (старые)</option>
          <option value="level:asc">По уровню</option>
          <option value="status:asc">По статусу</option>
        </select>

        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => {
              setOverdueOnly(e.target.checked);
              setPage(1);
            }}
          />
          Только просроченные
        </label>

        <button type="button" className="btn btn-sm btn-secondary" onClick={resetFilters}>
          Сбросить
        </button>
      </div>

      {/* Table */}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Заголовок / Тип</th>
              <th>Объект / Актив</th>
              <th>Уровень</th>
              <th>Ответственный</th>
              <th>Статус</th>
              <th>Закрытие</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: 24 }}>
                  Загрузка данных безопасности...
                </td>
              </tr>
            ) : incidents.length === 0 ? (
              <tr>
                <td colSpan="8" style={{ textAlign: 'center', padding: 24, color: '#64748b' }}>
                  По заданным критериям инциденты не найдены
                </td>
              </tr>
            ) : (
              incidents.map((inc) => (
                <tr
                  key={inc.id}
                  className={
                    inc.isOverdue
                      ? 'row-overdue'
                      : inc.status === 'Ложная тревога'
                        ? 'row-false-alarm'
                        : ''
                  }
                >
                  <td>#{inc.id}</td>
                  <td>
                    <strong>{inc.title}</strong>
                    <div style={{ fontSize: 12, color: '#64748b' }}>
                      {inc.category} • {inc.type}
                    </div>
                  </td>
                  <td>
                    <div>{inc.location}</div>
                    {inc.affectedAsset && (
                      <div style={{ fontSize: 12, color: '#0369a1' }}>Актив: {inc.affectedAsset}</div>
                    )}
                  </td>
                  <td>
                    <span className={`badge badge-${inc.level.toLowerCase()}`}>{inc.level}</span>
                  </td>
                  <td style={{ color: inc.reporter ? '#15803d' : '#64748b', fontWeight: inc.reporter ? 600 : 400 }}>
                    {inc.reporter || 'Не назначен'}
                  </td>
                  <td>
                    <span className={getStatusBadgeClass(inc.status)}>{inc.status}</span>
                    {inc.isOverdue && (
                      <div style={{ fontSize: 11, color: '#dc2626', fontWeight: 700, marginTop: 3 }}>
                        ⚠️ Просрочено ({inc.daysOpen} дн.)
                      </div>
                    )}
                  </td>
                  <td style={{ fontSize: 12.5 }}>{inc.resolvedAt || '—'}</td>
                  <td>
                    <div className="actions-cell">
                      <Link to={`/incidents/${inc.id}`} className="btn btn-sm btn-outline">
                        Досье
                      </Link>
                      {(canManageIncidents || (user.role === 'user' && inc.status === 'Открыт')) && (
                        <Link to={`/incidents/${inc.id}/edit`} className="btn btn-sm btn-secondary">
                          Изменить
                        </Link>
                      )}
                      {canManageIncidents && (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() => setDeleteTarget(inc)}
                        >
                          Удалить
                        </button>
                      )}
                      {inc.isOverdue && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ background: '#7f1d1d', color: '#fff' }}
                          onClick={() => generateGostActPDF(inc)}
                        >
                          Акт (ГОСТ) ↓
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="pagination">
        <div style={{ fontSize: 13, color: '#475569' }}>
          Страница <strong>{pagination.page}</strong> из <strong>{pagination.pages}</strong> (всего: {pagination.total})
        </div>
        <div className="pagination-controls">
          <button
            type="button"
            className="btn btn-sm btn-outline"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ← Назад
          </button>
          <button
            type="button"
            className="btn btn-sm btn-outline"
            disabled={page >= pagination.pages}
            onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
          >
            Вперёд →
          </button>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Удаление инцидента"
        message={
          deleteTarget
            ? `Вы уверены, что хотите безвозвратно удалить инцидент #${deleteTarget.id} «${deleteTarget.title}»? Действие будет зафиксировано в журнале аудита.`
            : ''
        }
        confirmText="Удалить"
        danger
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
