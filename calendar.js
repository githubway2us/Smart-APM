module.exports = ({ app, db, auth, bad, log }) => {
  const boss = u => ['head', 'admin'].includes(u.role);

  app.get('/api/events', auth(), async (req, res) => {
    try {
      const u = req.user;

      const result = await db.query(
        'SELECT * FROM public.events ORDER BY date, time'
      );

      const events = result.rows.filter(e =>
        boss(u) ||
        (
          (e.roles === 'all' || String(e.roles || '').split(',').includes(u.role)) &&
          (!e.district || e.district === u.district)
        )
      );

      res.json(events);
    } catch (error) {
      console.error('Events error:', error.message);
      res.status(500).json({ error: 'โหลดนัดหมายไม่สำเร็จ' });
    }
  });

  app.post('/api/events', auth('head'), async (req, res) => {
    try {
      const { date, time, title, detail, roles, district } = req.body;

      if (
        typeof date !== 'string' ||
        !/^\d{4}-\d\d-\d\d$/.test(date) ||
        !title ||
        !roles
      ) {
        return bad(res, 'ระบุวันที่ หัวข้อ และผู้ที่เห็นได้');
      }

      await db.query(
        `INSERT INTO public.events
          (date, time, title, detail, roles, district)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [date, time || null, title, detail || null, String(roles), district || null]
      );

      await log(req.user, 'เพิ่มนัดสำคัญ ' + date);

      res.json({ ok: true });
    } catch (error) {
      console.error('Create event error:', error.message);
      res.status(500).json({ error: 'เพิ่มนัดหมายไม่สำเร็จ' });
    }
  });

  app.post('/api/events/:id/delete', auth('head'), async (req, res) => {
    try {
      const result = await db.query(
        'DELETE FROM public.events WHERE id = $1',
        [req.params.id]
      );

      if (!result.rowCount) {
        return bad(res, 'ไม่พบนัดหมาย');
      }

      await log(req.user, 'ลบนัดสำคัญ ' + req.params.id);

      res.json({ ok: true });
    } catch (error) {
      console.error('Delete event error:', error.message);
      res.status(500).json({ error: 'ลบนัดหมายไม่สำเร็จ' });
    }
  });

  app.get('/api/reports', auth(), async (req, res) => {
    try {
      const result = await db.query(
        `SELECT r.*, u.code, u.name
         FROM public.reports r
         JOIN public.users u ON u.id = r.user_id
         WHERE $1::boolean OR r.user_id = $2
         ORDER BY r.id DESC
         LIMIT 200`,
        [boss(req.user), req.user.id]
      );

      res.json(result.rows);
    } catch (error) {
      console.error('Reports error:', error.message);
      res.status(500).json({ error: 'โหลดรายงานไม่สำเร็จ' });
    }
  });

  app.post('/api/reports', auth(), async (req, res) => {
    try {
      const body = String(req.body.body || '').trim().slice(0, 5000);
      const planDate = req.body.plan_date;

      if (!body || !planDate) {
        return bad(res, 'ระบุวันที่และรายละเอียดแผน');
      }

      await db.query(
        `INSERT INTO public.reports (user_id, at, plan_date, body)
         VALUES ($1, $2, $3, $4)`,
        [req.user.id, Date.now(), planDate, body]
      );

      res.json({ ok: true });
    } catch (error) {
      console.error('Create report error:', error.message);
      res.status(500).json({ error: 'ส่งรายงานไม่สำเร็จ' });
    }
  });

  app.post('/api/reports/:id/ack', auth('head'), async (req, res) => {
    try {
      const result = await db.query(
        `UPDATE public.reports
         SET ack_at = $1, comment = $2
         WHERE id = $3 AND ack_at IS NULL`,
        [Date.now(), String(req.body.comment || ''), req.params.id]
      );

      if (!result.rowCount) {
        return bad(res, 'รายงานนี้ถูกรับทราบแล้ว หรือไม่พบรายงาน');
      }

      await log(req.user, 'รับทราบแผนงาน ' + req.params.id);

      res.json({ ok: true });
    } catch (error) {
      console.error('Acknowledge report error:', error.message);
      res.status(500).json({ error: 'รับทราบรายงานไม่สำเร็จ' });
    }
  });
};