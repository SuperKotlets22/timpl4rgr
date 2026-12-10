import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import ConfirmModal from '../components/ConfirmModal';
import { generateGostActPDF } from '../utils/pdfExport';

export default function IncidentDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, canManageIncidents } = useAuth();
  const { addToast } = useToast();

  const [incident, setIncident] = useState(null);
  const [loading, setLoading] = useState(true);
  const [commentText, setCommentText] = useState('');
  const [nextStatus, setNextStatus] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/incidents/${id}`);
      setIncident(res.data);
      setNextStatus(res.data.status);
    } catch {
      setIncident(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setSubmittingComment(true);
    try {
      const payload = { comment: commentText.trim() };
      if (canManageIncidents && nextStatus && nextStatus !== incident.status) {
        payload.status = nextStatus;
      }
      await api.post(`/incidents/${id}/comments`, payload);
      addToast('success', 'Комментарий добавлен в историю инцидента.');
      setCommentText('');
      loadDetail();
    } catch (err) {
      const msg =
        (err.response && err.response.data && err.response.data.error && err.response.data.error.message) ||
        'Не удалось добавить комментарий.';
      addToast('error', msg);
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/incidents/${id}`);
      addToast('success', `Инцидент #${id} удалён.`);
      navigate('/incidents');
    } catch {
      setConfirmDelete(false);
    }
  };

  if (loading) return <div className="card">Загрузка досье инцидента...</div>;
  if (!incident) {
    return (
      <div className="card">
        <h3>Инцидент недоступен</h3>
        <p>Запись не найдена либо у вас нет прав доступа к ней.</p>
        <Link to="/incidents" className="btn btn-primary">
          Вернуться к списку
        </Link>
      </div>
    );
  }

  const mapUrl = `https://yandex.ru/map-widget/v1/?text=${encodeURIComponent(incident.location)}`;

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Досье #{incident.id}: {incident.title}
            </h2>
            <div style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>
              Категория: <strong>{incident.category}</strong> • Дата фиксации: <strong>{incident.date}</strong>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {incident.isOverdue && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: '#7f1d1d', color: '#fff' }}
                onClick={() => generateGostActPDF(incident)}
              >
                Скачать акт ГОСТ (PDF) ↓
              </button>
            )}
            {(canManageIncidents || (user.role === 'user' && incident.status === 'Открыт')) && (
              <Link to={`/incidents/${incident.id}/edit`} className="btn btn-sm btn-secondary">
                Редактировать
              </Link>
            )}
            {canManageIncidents && (
              <button type="button" className="btn btn-sm btn-danger" onClick={() => setConfirmDelete(true)}>
                Удалить
              </button>
            )}
            <Link to="/incidents" className="btn btn-sm btn-outline">
              ← К списку
            </Link>
          </div>
        </div>

        <div className="form-grid">
          <div>
            <p>
              <strong>⚠️ Тип угрозы:</strong> {incident.type}
            </p>
            <p>
              <strong>🚨 Уровень критичности:</strong>{' '}
              <span className={`badge badge-${incident.level.toLowerCase()}`}>{incident.level}</span>
            </p>
            <p>
              <strong>📝 Текущий статус:</strong> <strong>{incident.status}</strong>{' '}
              {incident.isOverdue && (
                <span style={{ color: '#dc2626', fontWeight: 700 }}>(Просрочено: {incident.daysOpen} дн.)</span>
              )}
            </p>
            <p>
              <strong>🕒 Время закрытия:</strong> {incident.resolvedAt || 'Не закрыт'}
            </p>
          </div>
          <div>
            <p>
              <strong>📍 Локация / Адрес:</strong> {incident.location}
            </p>
            <p>
              <strong>💻 Затронутый актив:</strong> {incident.affectedAsset || 'Не указан'}
            </p>
            <p>
              <strong>🌐 IP-адрес источника:</strong> {incident.sourceIp || 'Не указан'}
            </p>
            <p>
              <strong>👮 Ответственный специалист:</strong> {incident.reporter || 'Не назначен'}
            </p>
            <p>
              <strong>👤 Автор заявки:</strong> {incident.creatorName || 'Система'}
            </p>
          </div>
        </div>

        <div style={{ marginTop: 12, padding: 14, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <strong>📋 Подробное описание:</strong>
          <p style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{incident.description}</p>
        </div>

        {/* Preserved Yandex Map widget from Lab 1 */}
        <div style={{ marginTop: 20 }}>
          <h4 style={{ marginBottom: 8 }}>Карта места происшествия (Яндекс.Карты)</h4>
          <iframe
            src={mapUrl}
            width="100%"
            height="280"
            frameBorder="0"
            allowFullScreen
            style={{ borderRadius: 10, border: '1px solid #cbd5e1' }}
            title="Yandex Map"
          />
        </div>
      </div>

      {/* History & Comments */}
      <div className="card">
        <h3 className="card-title" style={{ marginBottom: 14 }}>
          История изменений и комментарии ({incident.comments ? incident.comments.length : 0})
        </h3>

        <div className="timeline" style={{ marginBottom: 20 }}>
          {!incident.comments || incident.comments.length === 0 ? (
            <p style={{ color: '#64748b' }}>История комментариев пока пуста.</p>
          ) : (
            incident.comments.map((c) => (
              <div key={c.id} className="timeline-item">
                <div className="timeline-meta">
                  <strong>{c.authorName}</strong> • {new Date(c.createdAt).toLocaleString('ru-RU')}
                  {c.newStatus && (
                    <span style={{ marginLeft: 8, color: '#1d4ed8', fontWeight: 600 }}>
                      [{c.oldStatus ? `${c.oldStatus} → ` : ''}
                      {c.newStatus}]
                    </span>
                  )}
                </div>
                <div>{c.comment}</div>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleAddComment}>
          <div className="form-group">
            <label htmlFor="comment">Добавить комментарий по обработке</label>
            <textarea
              id="comment"
              className="textarea"
              placeholder="Опишите предпринятые меры или уточнения по инциденту..."
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              required
            />
          </div>

          {canManageIncidents && (
            <div className="form-group" style={{ maxWidth: 280 }}>
              <label htmlFor="nextStatus">Изменить статус (опционально)</label>
              <select
                id="nextStatus"
                className="select"
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value)}
              >
                <option value="Открыт">Открыт</option>
                <option value="В работе">В работе</option>
                <option value="Решен">Решен</option>
                <option value="Ложная тревога">Ложная тревога</option>
                <option value="Закрыт">Закрыт</option>
              </select>
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={submittingComment}>
            {submittingComment ? 'Отправка...' : 'Сохранить комментарий'}
          </button>
        </form>
      </div>

      <ConfirmModal
        open={confirmDelete}
        title="Удаление инцидента"
        message={`Удалить инцидент #${incident.id} «${incident.title}»? Это действие необратимо.`}
        confirmText="Удалить"
        danger
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
