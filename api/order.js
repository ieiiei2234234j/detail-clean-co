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

    const name = String(body.name || '').trim().slice(0, 80);
    const phone = String(body.phone || '').trim().slice(0, 40);
    const slot = String(body.slot || 'Сегодня').trim().slice(0, 40);
    const zone = String(body.zone || 'Столбцы').trim().slice(0, 60);
    const summary = String(body.summary || 'Заявка с сайта').trim().slice(0, 300);
    const price = String(body.price || '—').trim().slice(0, 40);
    const details = String(body.details || '').trim().slice(0, 800);

    if (!name || phone.replace(/\D/g, '').length < 7) {
      return res.status(400).json({ ok: false, error: 'Укажите имя и корректный телефон' });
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
      `👤 Имя: ${name}`,
      `📞 Телефон: ${phone}`,
      `📍 Зона: ${zone}`,
      `🗓 Слот: ${slot}`,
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
