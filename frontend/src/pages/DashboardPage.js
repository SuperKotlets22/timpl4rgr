import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function DashboardPage() {
  const { user, isAdmin, canManageIncidents } = useAuth();
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/incidents/stats')
      .then((res) => setStats(res.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="card">Загрузка показателей безопасности...</div>;
  }

  return (
    <div>
      <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <img
            src="/spiderman.png"
            alt="Служба безопасности"
            style={{ width: 64, height: 64, borderRadius: 12, objectFit: 'cover', boxShadow: '0 4px 12px rgba(0,0,0,0.2)' }}
          />
          <div>
            <h2 style={{ margin: '0 0 4px' }}>Добро пожаловать, {user.fullName}</h2>
            <p style={{ margin: 0, color: '#475569', fontSize: 14 }}>
              {user.role === 'user'
                ? 'Вы видите сводку по вашим заявкам об инцидентах безопасности.'
                : 'Мониторинг всех инцидентов информационной и комплексной безопасности в реальном времени.'}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link to="/incidents/new" className="btn btn-primary">
            + Зарегистрировать инцидент
          </Link>
          <Link to="/incidents" className="btn btn-outline">
            Перейти к журналу
          </Link>
          {isAdmin && (
            <Link to="/admin" className="btn btn-secondary">
              Панель администратора
            </Link>
          )}
        </div>
      </div>

      {stats && (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Всего инцидентов</div>
              <div className="kpi-value">{stats.total}</div>
            </div>
            <div className="kpi-card warning">
              <div className="kpi-label">Открыто / В работе</div>
              <div className="kpi-value">{stats.openCount}</div>
            </div>
            <div className="kpi-card danger">
              <div className="kpi-label">Просрочено SLA (≥ 5 дн.)</div>
              <div className="kpi-value" style={{ color: stats.overdueCount > 0 ? '#dc2626' : 'inherit' }}>
                {stats.overdueCount}
              </div>
            </div>
            <div className="kpi-card danger">
              <div className="kpi-label">Critical / High угрозы</div>
              <div className="kpi-value">{stats.criticalHighCount}</div>
            </div>
            <div className="kpi-card success">
              <div className="kpi-label">Успешно решено</div>
              <div className="kpi-value">{stats.resolvedCount}</div>
            </div>
          </div>

          <div className="form-grid">
            <div className="card">
              <h3 className="card-title" style={{ marginBottom: 12 }}>
                Распределение по статусам
              </h3>
              {Object.entries(stats.byStatus).map(([label, count]) => (
                <div key={label} style={{ marginBottom: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span>{label}</span>
                    <strong>{count}</strong>
                  </div>
                  <div style={{ height: 8, background: '#e2e8f0', borderRadius: 6, overflow: 'hidden', marginTop: 4 }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${stats.total ? Math.round((count / stats.total) * 100) : 0}%`,
                        background: label === 'Открыт' ? '#dc2626' : label === 'В работе' ? '#2563eb' : '#16a34a',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="card">
              <h3 className="card-title" style={{ marginBottom: 12 }}>
                Распределение по критичности
              </h3>
              {['Critical', 'High', 'Medium', 'Low'].map((lvl) => {
                const count = stats.byLevel[lvl] || 0;
                return (
                  <div key={lvl} style={{ marginBottom: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <span>{lvl}</span>
                      <strong>{count}</strong>
                    </div>
                    <div style={{ height: 8, background: '#e2e8f0', borderRadius: 6, overflow: 'hidden', marginTop: 4 }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${stats.total ? Math.round((count / stats.total) * 100) : 0}%`,
                          background:
                            lvl === 'Critical'
                              ? '#7f1d1d'
                              : lvl === 'High'
                                ? '#dc2626'
                                : lvl === 'Medium'
                                  ? '#d97706'
                                  : '#16a34a',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Последние инциденты</h3>
              <Link to="/incidents" className="btn btn-sm btn-outline">
                Все записи →
              </Link>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Заголовок</th>
                    <th>Категория</th>
                    <th>Уровень</th>
                    <th>Статус</th>
                    <th>Дата</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recent.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: 'center', color: '#64748b' }}>
                        Инциденты пока отсутствуют
                      </td>
                    </tr>
                  ) : (
                    stats.recent.map((inc) => (
                      <tr key={inc.id} className={inc.isOverdue ? 'row-overdue' : ''}>
                        <td>#{inc.id}</td>
                        <td>
                          <strong>{inc.title}</strong>
                          <div style={{ fontSize: 12, color: '#64748b' }}>{inc.location}</div>
                        </td>
                        <td>{inc.category}</td>
                        <td>
                          <span className={`badge badge-${inc.level.toLowerCase()}`}>{inc.level}</span>
                        </td>
                        <td>{inc.status}</td>
                        <td>{inc.date}</td>
                        <td>
                          <Link to={`/incidents/${inc.id}`} className="btn btn-sm btn-outline">
                            Досье
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {canManageIncidents && (
              <p style={{ marginTop: 12, marginBottom: 0, fontSize: 13, color: '#64748b' }}>
                Подсказка: для просроченных инцидентов (≥ 5 дней в статусе «Открыт» или «В работе») в журнале доступна генерация PDF-акта по ГОСТ Р 57839-2017.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
