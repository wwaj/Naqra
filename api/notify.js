const SB = 'https://qxdtnvboyasfvyrvlced.supabase.co';
const KEY = 'sb_publishable_a9efWD3OCc3ROSaZhRb9TQ_tP1MbG4U';
const APP = '0c730b3f-ca31-49d5-8142-c30faba26af4';

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const id = (req.body && req.body.id) || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'bad id' });

  const r = await fetch(`${SB}/rest/v1/orders?id=eq.${id}&select=number,status`, { headers: { apikey: KEY } });
  const rows = await r.json();
  const o = Array.isArray(rows) ? rows[0] : null;
  if (!o || o.status !== 'ready') return res.status(409).json({ error: 'order not ready' });

  const k = process.env.ONESIGNAL_API_KEY;
  if (!k) return res.status(500).json({ error: 'missing ONESIGNAL_API_KEY' });

  const text = `طلبك رقم ${o.number} جاهز، تفضل بالاستلام`;
  const p = await fetch('https://api.onesignal.com/notifications', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: 'Key ' + k },
    body: JSON.stringify({
      app_id: APP,
      target_channel: 'push',
      include_aliases: { external_id: [id] },
      headings: { en: 'طلبك جاهز', ar: 'طلبك جاهز' },
      contents: { en: text, ar: text },
      ttl: 600
    })
  });
  res.status(p.ok ? 200 : 502).send(await p.text());
};
