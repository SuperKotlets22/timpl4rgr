import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function IncidentFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { canManageIncidents } = useAuth();
  const { addToast } = useToast();

  const isEdit = Boolean(id);
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [formData, setFormData] = useState({
    title: '',
    date: new Date().toISOString().slice(0, 10),
    description: '',
    location: '',
    category: 'Информационная безопасность',
    type: '',
    level: 'Medium',
    status: 'Автоматически',
    reporter: '',
    affectedAsset: '',
    sourceIp: '',
  });

  useEffect(() => {
    if (!isEdit) return;
    api
      .get(`/incidents/${id}`)
      .then((res) => {
        const d = res.data;
        let selectStatus = d.status;
        if (selectStatus === 'Открыт' || selectStatus === 'В работе') {
          selectStatus = 'Автоматически';
        }
        setFormData({
          title: d.title || '',
          date: d.date || new Date().toISOString().slice(0, 10),
          description: d.description || '',
          location: d.location || '',
          category: d.category || 'Информационная безопасность',
          type: d.type || '',
          level: d.level || 'Medium',
          status: selectStatus,
          reporter: d.reporter || '',
          affectedAsset: d.affectedAsset || '',
          sourceIp: d.sourceIp || '',
        });
      })
      .catch(() => {
        navigate('/incidents');
      })
      .finally(() => setLoading(false));
  }, [id, isEdit, navigate]);

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    const payload = {
      title: formData.title,
      date: formData.date,
      description: formData.description,
      location: formData.location,
      category: formData.category,
      type: formData.type,
      level: formData.level,
      affectedAsset: formData.affectedAsset,
      sourceIp: formData.sourceIp,
    };

    if (canManageIncidents) {
      payload.status = formData.status;
      payload.reporter = formData.reporter;
    }

    try {
      if (isEdit) {
        await api.put(`/incidents/${id}`, payload);
        addToast('success', `Инцидент #${id} обновлён.`);
        navigate(`/incidents/${id}`);
      } else {
        const res = await api.post('/incidents', payload);
        addToast('success', `Инцидент #${res.data.id} успешно зарегистрирован.`);
        navigate(`/incidents/${res.data.id}`);
      }
    } catch (err) {
      const msg =
        (err.response && err.response.data && err.response.data.error && err.response.data.error.message) ||
        'Ошибка при сохранении инцидента.';
      setError(msg);
      addToast('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="card">Загрузка данных инцидента...</div>;

  return (
    <div className="card" style={{ maxWidth: 820, margin: '0 auto' }}>
      <div className="card-header">
        <h2 className="card-title">
          {isEdit ? `Редактирование инцидента #${id}` : 'Регистрация нового инцидента безопасности'}
        </h2>
        <Link to="/incidents" className="btn btn-sm btn-outline">
          ← Отмена
        </Link>
      </div>

      {error && <div className="alert-banner alert-error">{error}</div>}

      <form onSubmit={handleSubmit}>
        <div className="form-grid">
          <div className="form-group">
            <label htmlFor="title">Заголовок инцидента *</label>
            <input
              id="title"
              name="title"
              className="input"
              placeholder="Например: Попытка подбора пароля SSH"
              value={formData.title}
              onChange={handleChange}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="date">Дата фиксации *</label>
            <input
              id="date"
              name="date"
              type="date"
              className="input"
              value={formData.date}
              onChange={handleChange}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="category">Категория безопасности *</label>
            <select
              id="category"
              name="category"
              className="select"
              value={formData.category}
              onChange={handleChange}
            >
              <option value="Информационная безопасность">Информационная безопасность</option>
              <option value="Сетевая безопасность">Сетевая безопасность</option>
              <option value="Контроль доступа">Контроль доступа</option>
              <option value="Физическая безопасность">Физическая безопасность</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="type">Тип угрозы *</label>
            <input
              id="type"
              name="type"
              className="input"
              placeholder="SQLi / Фишинг / Brute-force / Нарушение периметра"
              value={formData.type}
              onChange={handleChange}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="location">Объект / Адрес *</label>
            <input
              id="location"
              name="location"
              className="input"
              placeholder="Новосибирск, ЦОД №1 / ТЦ Галерея"
              value={formData.location}
              onChange={handleChange}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="level">Уровень критичности *</label>
            <select id="level" name="level" className="select" value={formData.level} onChange={handleChange}>
              <option value="Low">Низкий (Low)</option>
              <option value="Medium">Средний (Medium)</option>
              <option value="High">Высокий (High)</option>
              <option value="Critical">Критический (Critical)</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="affectedAsset">Затронутый актив (сервер, АРМ, сервис)</label>
            <input
              id="affectedAsset"
              name="affectedAsset"
              className="input"
              placeholder="SRV-WEB-01 / WS-BUH-04"
              value={formData.affectedAsset}
              onChange={handleChange}
            />
          </div>

          <div className="form-group">
            <label htmlFor="sourceIp">IP-адрес источника (опционально)</label>
            <input
              id="sourceIp"
              name="sourceIp"
              className="input"
              placeholder="185.220.101.42"
              value={formData.sourceIp}
              onChange={handleChange}
            />
          </div>
        </div>

        {canManageIncidents && (
          <div className="form-grid" style={{ marginTop: 6, padding: 14, background: '#f8fafc', borderRadius: 8 }}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label htmlFor="status">Статус обработки (только Специалист ИБ / Админ)</label>
              <select id="status" name="status" className="select" value={formData.status} onChange={handleChange}>
                <option value="Автоматически">Автоматически (Открыт / В работе по назначению)</option>
                <option value="Решен">Решен</option>
                <option value="Ложная тревога">Ложная тревога</option>
                <option value="Закрыт">Закрыт</option>
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label htmlFor="reporter">Назначенный специалист ИБ</label>
              <input
                id="reporter"
                name="reporter"
                className="input"
                placeholder="ФИО специалиста (автоматически переведёт в «В работе»)"
                value={formData.reporter}
                onChange={handleChange}
              />
            </div>
          </div>
        )}

        <div className="form-group" style={{ marginTop: 14 }}>
          <label htmlFor="description">Подробное описание инцидента *</label>
          <textarea
            id="description"
            name="description"
            className="textarea"
            placeholder="Опишите обстоятельства обнаружения, признаки атаки или нарушения..."
            value={formData.description}
            onChange={handleChange}
            required
          />
        </div>

        <div style={{ display: 'flex', gap: 10 }}>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Сохранение...' : isEdit ? 'Сохранить изменения' : 'Создать инцидент'}
          </button>
          <Link to="/incidents" className="btn btn-secondary">
            Отмена
          </Link>
        </div>
      </form>
    </div>
  );
}
