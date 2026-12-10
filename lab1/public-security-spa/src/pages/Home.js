import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import html2pdf from 'html2pdf.js'; // Импортируем генератор PDF

const Home = () => {
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);

  // ВАЖНО: Проверьте свой внешний IP и порт!
  const API_URL = 'http://localhost:5000//incidents';

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const response = await axios.get(API_URL);
      setIncidents(response.data);
    } catch (error) {
      console.error("Ошибка загрузки:", error);
      alert("Не удалось подключиться к базе данных!");
    } finally {
      setLoading(false); 
    }
  };

  const deleteIncident = async (id) => {
    if(window.confirm("Удалить запись об инциденте?")) {
      try {
        await axios.delete(`${API_URL}/${id}`);
        loadData();
      } catch (error) {
        alert("Ошибка при удалении!");
      }
    }
  };

  // ФУНКЦИЯ ГЕНЕРАЦИИ PDF ОТЧЕТА
  const generatePDF = (incident, days) => {
    const element = document.createElement('div');
    element.innerHTML = `
      <div style="padding: 40px; font-family: 'Times New Roman', serif; color: black;">
          <h2 style="text-align: center; color: darkred;">АКТ О НАРУШЕНИИ ТРЕБОВАНИЙ БЕЗОПАСНОСТИ</h2>
          <h3 style="text-align: center;">(Несоответствие нормам ГОСТ Р 57839-2017)</h3>
          <hr style="margin: 20px 0;" />
          <p><strong>Дата формирования акта:</strong> ${new Date().toLocaleDateString('ru-RU')}</p>
          <p><strong>Идентификатор инцидента:</strong> №${incident.id}</p>
          <p><strong>Объект (Локация):</strong> ${incident.location}</p>
          <p><strong>Суть угрозы:</strong> ${incident.title} (${incident.type})</p>
          <p><strong>Ответственный сотрудник:</strong> ${incident.reporter || 'Не назначен'}</p>
          <br/>
          <p style="font-size: 18px;"><b>ЗАКЛЮЧЕНИЕ ЭКСПЕРТНОЙ КОМИССИИ:</b></p>
          <p style="line-height: 1.5;">Установлено, что указанный инцидент находится в статусе <b>«${incident.status}»</b> на протяжении <b>${days} дней</b> (дата первичной фиксации: ${incident.date}).</p>
          <p style="line-height: 1.5;">Согласно требованиям безопасности (ГОСТ), критические и средние инциденты должны устраняться и закрываться в срок не более 3-х суток. Превышение норматива на ${days - 3} дней свидетельствует о том, что система безопасности и регламент реагирования на объекте <b>не соответствуют</b> установленным государственным стандартам.</p>
          <br/><br/><br/>
          <p>Подпись ответственного лица: ____________________ / Администратор СИБ /</p>
      </div>
    `;

    const opt = {
      margin:       1,
      filename:     `Act_GOST_Violation_Incident_${incident.id}.pdf`,
      image:        { type: 'jpeg', quality: 0.98 },
      html2canvas:  { scale: 2 },
      jsPDF:        { unit: 'in', format: 'a4', orientation: 'portrait' }
    };

    html2pdf().set(opt).from(element).save();
  };

  if (loading) return <div style={{ padding: '20px', fontSize: '18px' }}>Загрузка данных безопасности...</div>;

  return (
    <div>
      <h3>Журнал инцидентов (ТЦ, Вокзалы, Аэропорты)</h3>

      <div style={{ textAlign: 'center', margin: '20px 0' }}>
        <img 
          src="/spiderman.png" 
          alt="Служба безопасности" 
          style={{ borderRadius: '15px', boxShadow: '0 6px 20px rgba(0,0,0,0.4)', maxWidth: '200px' }}
        />
      </div>

      <Link to="/add"><button style={{ marginBottom: '15px' }}>+ Зарегистрировать инцидент</button></Link>
      <table border="1" cellPadding="10" style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead>
          <tr>
            <th>Заголовок</th>
            <th>Объект</th>
            <th>Уровень</th>
            <th>Сотрудник</th>
            <th>Статус</th>
            <th>Время закрытия</th>
            <th>Действия</th>
          </tr>
        </thead>
        <tbody>
          {incidents.length === 0 ? (
            <tr><td colSpan="7" style={{ textAlign: 'center' }}>Нет данных</td></tr>
          ) : (
            incidents.map(inc => {
              // ВЫЧИСЛЯЕМ СКОЛЬКО ДНЕЙ ИНЦИДЕНТУ
              const today = new Date();
              const incDate = new Date(inc.date);
              // Разница во времени в днях
              const diffDays = Math.floor((today - incDate) / (1000 * 60 * 60 * 24));
              
              // Проверяем: висит ли он в работе/открыт 5 дней или больше
              const isOverdue = (inc.status === 'В работе' || inc.status === 'Открыт' || inc.status === 'Автоматически') && diffDays >= 5;

              return (
                <tr key={inc.id} style={{ backgroundColor: isOverdue ? '#ffebee' : inc.status === 'Ложная тревога' ? '#f0f0f0' : 'transparent' }}>
                  <td>{inc.title}</td>
                  <td>{inc.location}</td>
                  <td style={{ color: inc.level === 'High' ? 'red' : 'black', fontWeight: 'bold' }}>{inc.level}</td>
                  <td style={{ color: inc.reporter ? 'green' : 'gray' }}>{inc.reporter || 'Не назначен'}</td>
                  <td style={{ fontWeight: 'bold', color: isOverdue ? 'red' : 'black' }}>
                    {inc.status}
                    {isOverdue && <span style={{display: 'block', fontSize: '12px', color: 'red'}}>⚠️ Просрочено ({diffDays} дн.)</span>}
                  </td>
                  <td>{inc.resolvedAt || '—'}</td>
                  
                  <td>
                    <Link to={`/detail/${inc.id}`}><button>Досье</button></Link>
                    <Link to={`/edit/${inc.id}`}><button style={{ marginLeft: '5px' }}>Изменить</button></Link>
                    <button onClick={() => deleteIncident(inc.id)} style={{ marginLeft: '5px', color: 'red' }}>Удалить</button>
                    
                    {/* КНОПКА ГЕНЕРАЦИИ PDF ПОЯВЛЯЕТСЯ ТОЛЬКО У ПРОСРОЧЕННЫХ */}
                    {isOverdue && (
                      <button 
                        onClick={() => generatePDF(inc, diffDays)} 
                        style={{ marginLeft: '5px', backgroundColor: 'darkred', color: 'white', fontWeight: 'bold', border: 'none', padding: '5px 10px', borderRadius: '3px', cursor: 'pointer' }}>
                        Акт (ГОСТ) ↓
                      </button>
                    )}
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  );
};

export default Home;