const SB = 'https://qxdtnvboyasfvyrvlced.supabase.co';
const KEY = 'sb_publishable_a9efWD3OCc3ROSaZhRb9TQ_tP1MbG4U';
const APP = '0c730b3f-ca31-49d5-8142-c30faba26af4';

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const id = (req.body && req.body.id) || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'bad id' });

  const r = await fetch(`${SB}/rest/v1/rpc/get_order`, {
    method: 'POST',
    headers: { apikey: KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ p_id: id })
  });
  const o = await r.json();
  if (!o || o.status !== 'ready' || o.seen || !o.ready_at || Date.now() - Date.parse(o.ready_at) > 120000)
    return res.status(409).json({ error: 'not eligible' });

  const k = process.env.ONESIGNAL_API_KEY;
  if (!k) return res.status(500).json({ error: 'missing ONESIGNAL_API_KEY' });

  const text = `طلبك رقم ${o.number} جاهز، تفضل بالاستلام`;
  const p = await fetch('https://api.onesignal.com/notifications', {
    method: 'POST',
    headers: { 'content-type': 'application/json', Authorization: 'Key ' + k },
    body: JSON.stringify({
      app_id: APP, target_channel: 'push',
      url: `https://${req.headers.host}/?shop=${encodeURIComponent(o.slug || 'demo')}`,
      include_aliases: { external_id: [id] },
      headings: { en: 'طلبك جاهز', ar: 'طلبك جاهز' },
      contents: { en: text, ar: text }, ttl: 600
    })
  });
  res.status(p.ok ? 200 : 502).send(await p.text());
};
