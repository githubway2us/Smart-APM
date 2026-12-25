module.exports = ({ app, db, auth }) => {
  const staff = u => ['admin', 'officer', 'head'].includes(u.role);

  const parseTeam = value => {
    try {
      const team = JSON.parse(value || '[]');
      return Array.isArray(team) ? team.map(Number) : [];
    } catch {
      return [];
    }
  };

  app.get('/api/notify', auth(), async (req, res) => {
    try {
      const u = req.user;

      await db.query(
        'UPDATE public.users SET last_seen = $1 WHERE id = $2',
        [Date.now(), u.id]
      );

      const chatsResult = await db.query(
        `SELECT c.thread,
                COUNT(*) AS n,
                MAX(c.id) AS last
         FROM public.chats c
         LEFT JOIN public.reads r
           ON r.user_id = $1 AND r.thread = c.thread
         WHERE c.user_id <> $1
           AND c.id > COALESCE(r.last, 0)
           AND ($2::boolean OR c.thread = $1)
         GROUP BY c.thread
         ORDER BY MAX(c.id) DESC`,
        [u.id, staff(u)]
      );

      const chats = chatsResult.rows;

      let jobs = [];
      let jobsN = 0;

      if (staff(u)) {
        const want = u.role === 'head'
          ? ['รออนุมัติ', 'รอตรวจผล']
          : ['รอมอบหมาย', 'ส่งกลับแก้ไข'];

        const result = await db.query(
          'SELECT COUNT(*) AS n FROM public.cases WHERE status = ANY($1::text[])',
          [want]
        );

        jobsN = Number(result.rows[0].n);
      } else {
        const result = await db.query(
          `SELECT id, team
           FROM public.plans
           WHERE status = 'มอบหมายแล้ว'`
        );

        jobs = result.rows
          .filter(p => parseTeam(p.team).includes(Number(u.id)))
          .map(p => p.id + ':มอบหมายแล้ว');

        jobsN = jobs.length;
      }

      let reports = 0;

      if (u.role === 'head') {
        const result = await db.query(
          `SELECT COUNT(*) AS n
           FROM public.reports
           WHERE ack_at IS NULL
             AND COALESCE(status, 'sent') = 'sent'`
        );

        reports = Number(result.rows[0].n);
      }

      res.json({ chats, reports, jobsN, jobs });
    } catch (error) {
      console.error('Notify error:', error.message);
      res.status(500).json({ error: 'โหลดการแจ้งเตือนไม่สำเร็จ' });
    }
  });

  app.post('/api/chat/read', auth(), async (req, res) => {
    try {
      const t = staff(req.user)
        ? Number(req.body.user)
        : Number(req.user.id);

      if (!Number.isSafeInteger(t) || t <= 0) {
        return res.status(400).json({ error: 'ผู้ใช้ไม่ถูกต้อง' });
      }

      const client = await db.getClient();

      try {
        await client.query('BEGIN');

        await client.query(
          `INSERT INTO public.reads (user_id, thread, last)
           SELECT $1, $2, COALESCE(MAX(id), 0)
           FROM public.chats
           WHERE thread = $2
           ON CONFLICT (user_id, thread)
           DO UPDATE SET last = EXCLUDED.last`,
          [req.user.id, t]
        );

        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }

      res.json({ ok: true });
    } catch (error) {
      console.error('Chat read error:', error.message);
      res.status(500).json({ error: 'บันทึกสถานะอ่านข้อความไม่สำเร็จ' });
    }
  });
};