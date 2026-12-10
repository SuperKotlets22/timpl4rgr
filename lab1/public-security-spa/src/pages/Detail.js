import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import axios from 'axios';

const Detail = () => {
  const { id } = useParams();
  const [incident, setIncident] = useState(null);

  // ВАЖНО: Убедитесь, что IP и порт 6118 совпадают с вашими!
  const API_URL = 'http://localhost:5000/incidents';

  useEffect(() => {
    axios.get(`${API_URL}/${id}`)
      .then(res => setIncident(res.data))
      .catch(err => console.error(err));
  }, [id]);

  if (!incident) return <div style={{ padding: '20px' }}>Загрузка досье...</div>;

  // Формируем ссылку для Яндекс Карт на основе адреса из базы
  const mapUrl = `https://yandex.ru/map-widget/v1/?text=${encodeURIComponent(incident.location)}`;

  return (
    <div style={{ padding: '20px', maxWidth: '600px', backgroundColor: '#fff', borderRadius: '10px', boxShadow: '0 4px 10px rgba(0,0,0,0.1)' }}>
      <h3 style={{ borderBottom: '2px solid #eee', paddingBottom: '10px' }}>Досье №{incident.id}: {incident.title}</h3>
      
      <p><strong>📍 Место (Точный адрес):</strong> {incident.location}</p>
      <p><strong>⚠️ Тип угрозы:</strong> {incident.type}</p>
      <p><strong>🚨 Уровень опасности:</strong> <span style={{ color: incident.level === 'High' ? 'red' : 'black', fontWeight: 'bold' }}>{incident.level}</span></p>
      <p><strong>📝 Текущий статус:</strong> {incident.status}</p>
      <p><strong>🕒 Время закрытия:</strong> {incident.resolvedAt || 'Открыт'}</p>
      <p><strong>👮 Ответственный сотрудник:</strong> {incident.reporter || 'Не назначен'}</p>
      <p><strong>📋 Описание:</strong> {incident.description}</p>

      {/* Блок с Интерактивной Яндекс Картой */}
      <div style={{ marginTop: '20px', marginBottom: '20px' }}>
        <h4>Карта места происшествия:</h4>
        <iframe 
          src={mapUrl} 
          width="100%" 
          height="300" 
          frameBorder="0" 
          allowFullScreen={true}
          style={{ borderRadius: '10px', border: '1px solid #ccc' }}
          title="Yandex Map"
        ></iframe>
      </div>

      <Link to="/"><button style={{ padding: '10px 20px', cursor: 'pointer' }}>Назад к списку</button></Link>
    </div>
  );
};

export default Detail;