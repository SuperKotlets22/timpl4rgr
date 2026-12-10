import html2pdf from 'html2pdf.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Generates an official GOST R 57839-2017 violation act PDF for overdue incidents
 * (preserved from Lab 1 and hardened with HTML escaping against XSS).
 */
export function generateGostActPDF(incident) {
  const days = incident.daysOpen ?? 5;
  const element = document.createElement('div');
  element.innerHTML = `
    <div style="padding: 36px; font-family: 'Times New Roman', serif; color: #000;">
      <h2 style="text-align: center; color: #8b0000; margin-bottom: 6px;">
        АКТ О НАРУШЕНИИ ТРЕБОВАНИЙ БЕЗОПАСНОСТИ
      </h2>
      <h3 style="text-align: center; margin-top: 0;">
        (Несоответствие нормам ГОСТ Р 57839-2017 / SLA реагирования ИБ)
      </h3>
      <hr style="margin: 18px 0;" />
      <p><strong>Дата формирования акта:</strong> ${escapeHtml(new Date().toLocaleDateString('ru-RU'))}</p>
      <p><strong>Идентификатор инцидента:</strong> №${escapeHtml(incident.id)}</p>
      <p><strong>Категория:</strong> ${escapeHtml(incident.category)}</p>
      <p><strong>Объект (Локация):</strong> ${escapeHtml(incident.location)}</p>
      <p><strong>Затронутый актив:</strong> ${escapeHtml(incident.affectedAsset || 'Не указан')}</p>
      <p><strong>Суть угрозы:</strong> ${escapeHtml(incident.title)} (${escapeHtml(incident.type)})</p>
      <p><strong>Уровень критичности:</strong> ${escapeHtml(incident.level)}</p>
      <p><strong>Ответственный специалист:</strong> ${escapeHtml(incident.reporter || 'Не назначен')}</p>
      <br />
      <p style="font-size: 16px;"><strong>ЗАКЛЮЧЕНИЕ ЭКСПЕРТНОЙ КОМИССИИ:</strong></p>
      <p style="line-height: 1.55;">
        Установлено, что указанный инцидент находится в статусе
        <strong>«${escapeHtml(incident.status)}»</strong> на протяжении
        <strong>${escapeHtml(days)} дн.</strong> (дата первичной фиксации: ${escapeHtml(incident.date)}).
      </p>
      <p style="line-height: 1.55;">
        Согласно регламенту реагирования на инциденты безопасности и ГОСТ Р 57839-2017,
        критические и средние инциденты должны локализовываться и закрываться в срок не более 3 суток.
        Превышение норматива на <strong>${escapeHtml(Math.max(1, days - 3))} дн.</strong> свидетельствует о
        нарушении регламента реагирования и требует незамедлительного вмешательства службы ИБ.
      </p>
      <br /><br />
      <p>Подпись ответственного лица: ______________________ / Администратор СИБ /</p>
    </div>
  `;

  const opt = {
    margin: 0.6,
    filename: `Act_GOST_Violation_Incident_${incident.id}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2 },
    jsPDF: { unit: 'in', format: 'a4', orientation: 'portrait' },
  };

  html2pdf().set(opt).from(element).save();
}
