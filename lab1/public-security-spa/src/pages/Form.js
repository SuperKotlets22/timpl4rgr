import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';

const Form = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  
  const API_URL = 'http://localhost:5000//incidents'; 

  const [formData, setFormData] = useState({
    title: '', date: '', description: '', location: '', type: '', 
    level: 'Low', status: 'Автоматически', reporter: '', resolvedAt: ''
  });

  useEffect(() => {
    if (id) {
      axios.get(`${API_URL}/${id}`).then(res => {
        let loadedStatus = res.data.status;
        // Если статус Открыт или В работе, в селекте показываем "Автоматически"
        if (loadedStatus === 'Открыт' || loadedStatus === 'В работе') {
            loadedStatus = 'Автоматически';
        }
        setFormData({ ...res.data, status: loadedStatus });
      }).catch(err => console.error(err));
    }
  }, [id]);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // === ТА САМАЯ ЛОГИКА ПРЕПОДАВАТЕЛЯ ===
    let finalStatus = formData.status;
    let finalResolvedAt = formData.resolvedAt || null;

    if (finalStatus === 'Решен' || finalStatus === 'Ложная тревога') {
        // Если статус ручной, записываем текущую дату и время (если еще не записана)
        if (!finalResolvedAt) {
            finalResolvedAt = new Date().toLocaleString('ru-RU');
        }
    } else {
        // Если статус Автоматический, вычисляем его по наличию сотрудника
        finalStatus = (formData.reporter && formData.reporter.trim() !== '') ? 'В работе' : 'Открыт';
        finalResolvedAt = null; // Сбрасываем время завершения
    }

    const dataToSend = {
        ...formData,
        status: finalStatus,
        resolvedAt: finalResolvedAt
    };
    // ======================================

    try {
      if (id) {
        await axios.put(`${API_URL}/${id}`, dataToSend);
      } else {
        await axios.post(API_URL, dataToSend);
      }
      navigate('/');
    } catch (err) {
      alert("Ошибка при сохранении данных!");
      console.error(err);
    }
  };

  return (
    <div>
      <h3>{id ? 'Редактирование инцидента' : 'Регистрация нового инцидента'}</h3>
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', width: '300px', gap: '10px' }}>
        
        <input name="title" placeholder="Заголовок (например: Кража)" value={formData.title || ''} onChange={handleChange} required />
        <input name="date" type="date" value={formData.date || ''} onChange={handleChange} required />
        <textarea name="description" placeholder="Подробное описание..." value={formData.description || ''} onChange={handleChange} required />
        
        <input name="location" placeholder="Адрес (напр. Новосибирск, Карла Маркса 20)" value={formData.location || ''} onChange={handleChange} required />
        <input name="type" placeholder="Тип угрозы" value={formData.type || ''} onChange={handleChange} required />
        
        <select name="level" value={formData.level || 'Low'} onChange={handleChange}>
          <option value="Low">Низкий (Low)</option>
          <option value="Medium">Средний (Medium)</option>
          <option value="High">Высокий (High)</option>
        </select>

        {/* Измененный селект со статусами */}
        <select name="status" value={formData.status || 'Автоматически'} onChange={handleChange}>
          <option value="Автоматически">Автоматически (Открыт / В работе)</option>
          <option value="Решен">Решен</option>
          <option value="Ложная тревога">Ложная тревога</option>
        </select>

        <input name="reporter" placeholder="ФИО сотрудника (назначить)" value={formData.reporter || ''} onChange={handleChange} />

        <button type="submit" style={{ marginTop: '10px', padding: '5px' }}>Сохранить</button>
      </form>
    </div>
  );
};

export default Form;