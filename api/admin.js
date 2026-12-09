const { createClient } = require('@supabase/supabase-js');
const SB = 'https://qxdtnvboyasfvyrvlced.supabase.co';

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) return res.status(500).json({ error: 'missing SUPABASE_SECRET_KEY' });
  if (key.startsWith('sb_publishable_')) return res.status(500).json({ error: 'SUPABASE_SECRET_KEY يحتوي المفتاح العام (publishable). ضع المفتاح السري الذي يبدأ بـ sb_secret_' });
  const sb = createClient(SB, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  const { data: u, error: ue } = await sb.auth.getUser(token);
  if (ue || !u || !u.user) return res.status(401).json({ error: 'unauthorized' });
  const { data: ad, error: ae } = await sb.from('admins').select('user_id').eq('user_id', u.user.id).maybeSingle();
  if (ae) return res.status(500).json({ error: 'خطأ قاعدة البيانات: ' + ae.message });
  if (!ad) return res.status(403).json({ error: 'ليس لديك صلاحية أدمن. الحساب: ' + u.user.email + ' (' + u.user.id + ')' });

  const b = req.body || {};
  try {
    if (b.action === 'overview') {
      const [s, m, o, us] = await Promise.all([
        sb.from('shops').select('id,name,slug,active,created_at').order('created_at'),
        sb.from('shop_members').select('shop_id,user_id'),
        sb.from('orders').select('shop_id,created_at,rating').order('created_at', { ascending: false }).limit(5000),
        sb.auth.admin.listUsers({ page: 1, perPage: 200 })
      ]);
      const em = {};
      ((us.data && us.data.users) || []).forEach(x => (em[x.id] = x.email));
      const start = Math.floor((Date.now() + 3 * 3600e3) / 86400e3) * 86400e3 - 3 * 3600e3;
      const shops = (s.data || []).map(sh => {
        const os = (o.data || []).filter(x => x.shop_id === sh.id);
        const rs = os.filter(x => x.rating).map(x => x.rating);
        const mem = (m.data || []).find(x => x.shop_id === sh.id);
        return {
          id: sh.id, name: sh.name, slug: sh.slug, active: sh.active !== false,
          email: mem ? em[mem.user_id] || '' : '',
          today: os.filter(x => Date.parse(x.created_at) >= start).length,
          total: os.length,
          rating: rs.length ? (rs.reduce((a, c) => a + c, 0) / rs.length).toFixed(1) : null,
          last: os[0] ? os[0].created_at : null
        };
      });
      return res.json({ shops });
    }
    if (b.action === 'createShop') {
      const name = String(b.name || '').trim(), slug = String(b.slug || '').trim().toLowerCase();
      const email = String(b.email || '').trim(), password = String(b.password || '');
      if (!name || !/^[a-z0-9-]{3,30}$/.test(slug)) return res.status(400).json({ error: 'الاسم أو الرمز غير صحيح (رمز لاتيني ٣-٣٠ حرف)' });
      if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8) return res.status(400).json({ error: 'البريد أو كلمة المرور (٨ أحرف على الأقل) غير صحيحة' });
      const { data: nu, error: e1 } = await sb.auth.admin.createUser({ email, password, email_confirm: true });
      if (e1) return res.status(400).json({ error: e1.message });
      const { data: sh, error: e2 } = await sb.from('shops').insert({ name, slug }).select().single();
      if (e2) { await sb.auth.admin.deleteUser(nu.user.id); return res.status(400).json({ error: e2.message }); }
      const { error: e3 } = await sb.from('shop_members').insert({ user_id: nu.user.id, shop_id: sh.id });
      if (e3) return res.status(400).json({ error: e3.message });
      return res.json({ ok: true });
    }
    if (b.action === 'setActive') {
      const { error } = await sb.from('shops').update({ active: !!b.active }).eq('id', b.shop_id);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
    if (b.action === 'resetPassword') {
      const pw = String(b.password || '');
      if (pw.length < 8) return res.status(400).json({ error: 'كلمة المرور ٨ أحرف على الأقل' });
      const { data: mem } = await sb.from('shop_members').select('user_id').eq('shop_id', b.shop_id).limit(1).maybeSingle();
      if (!mem) return res.status(404).json({ error: 'ما فيه مستخدم لهذا المحل' });
      const { error } = await sb.auth.admin.updateUserById(mem.user_id, { password: pw });
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ ok: true });
    }
    return res.status(400).json({ error: 'unknown action' });
  } catch (e) {
    return res.status(500).json({ error: String((e && e.message) || e) });
  }
};
