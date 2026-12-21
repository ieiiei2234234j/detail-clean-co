const MODE_LABELS = {
  consult: 'Консультация',
  clean: 'Клининг',
  detail: 'Детейлинг',
};

function normalizeByPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  const local = digits.startsWith('375') ? digits.slice(3) : digits;
  if (!/^(25|29|33|44)\d{7}$/.test(local)) {
    return null;
  }
  return `+375 (${local.slice(0, 2)}) ${local.slice(2, 5)}-${local.slice(5, 7)}-${local.slice(7, 9)}`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};

    // Антиспам: если бот заполнил скрытое поле — тихо возвращаем ok
    if (body.website && String(body.website).trim() !== '') {
      return res.status(200).json({ ok: true });
    }

    const rawMode = String(body.mode || 'consult').trim().toLowerCase();
    const mode = MODE_LABELS[rawMode] ? rawMode : 'consult';
    const modeLabel = MODE_LABELS[mode];

    const name = String(body.name || '').trim().slice(0, 80);
    const phone = normalizeByPhone(body.phone);
    const slot = String(body.slot || 'Сегодня').trim().slice(0, 60);
    const zone = String(body.zone || 'Столбцы').trim().slice(0, 60);
    const summary = String(
      body.summary || (mode === 'consult' ? 'Консультация по услугам' : 'Заявка с сайта')
    ).trim().slice(0, 300);
    const price = String(
      body.price || (mode === 'consult' ? 'Без расчёта' : '—')
    ).trim().slice(0, 40);
    const details = String(
      body.details || (mode === 'consult' ? 'Режим: консультация' : '')
    ).trim().slice(0, 800);

    if (!name || !phone) {
      return res.status(400).json({
        ok: false,
        error: 'Укажите имя и корректный номер (+375 25/29/33/44 XXX-XX-XX)',
      });
    }

    const token = process.env.TELEGRAM_BOT_TOKEN;
    const chatId = process.env.TELEGRAM_CHAT_ID;
    const sheetsUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL;

    if (!token || !chatId) {
      return res.status(500).json({ ok: false, error: 'Не заданы переменные Telegram на сервере' });
    }

    const lines = [
      '🟡 Новая заявка — Detail & Clean Co.',
      '',
      `📌 Формат: ${modeLabel}`,
      `👤 Имя: ${name}`,
      `📞 Телефон: ${phone}`,
      `📍 Зона: ${zone}`,
      `🗓 Дата: ${slot}`,
      `🧼 Услуга: ${summary}`,
      `💰 Ориентир: ${price}`,
    ];
    if (details) lines.push(`📝 Детали: ${details}`);

    const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.join('\n'),
        disable_web_page_preview: true,
      }),
    });

    if (!tgRes.ok) {
      const errText = await tgRes.text();
      console.error('Telegram API error:', errText);
      return res.status(502).json({ ok: false, error: 'Ошибка отправки в Telegram' });
    }

    if (sheetsUrl) {
      await fetch(sheetsUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Minsk' }),
          mode: modeLabel,
          name,
          phone,
          zone,
          slot,
          summary,
          price,
          details,
        }),
      }).catch((err) => console.error('Sheets webhook error:', err));
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Order handler error:', err);
    return res.status(500).json({ ok: false, error: 'Ошибка сервера' });
  }
}
