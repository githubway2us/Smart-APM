const crypto = require('crypto');
const express = require('express');
const storage = require('./storage');

module.exports = ({ app, db, auth, bad, log }) => {
  const h = (req, k, max) => {
    try {
      return decodeURIComponent(req.headers[k] || '').trim().slice(0, max);
    } catch {
      return '';
    }
  };

  app.get('/api/library', auth(), async (req, res) => {
    try {
      const result = await db.query(
        `SELECT id, title, category, description, size, at
         FROM public.library
         ORDER BY category, title
         LIMIT 1000`
      );

      res.json(result.rows);
    } catch (error) {
      console.error('Library list error:', error.message);
      res.status(500).json({ error: 'โหลดเอกสารไม่สำเร็จ' });
    }
  });

  // รับ PDF ดิบ ไม่เกิน 30 MB
  app.post(
    '/api/library',
    auth('admin'),
    express.raw({ type: () => true, limit: '30mb' }),
    async (req, res) => {
      let file = null;
      let uploaded = false;

      try {
        const title = h(req, 'x-title', 200);
        const category = h(req, 'x-category', 80);
        const description = h(req, 'x-desc', 400);
        const b = req.body;

        if (!title || !category) {
          return bad(res, 'ระบุหัวข้อและหมวด');
        }

        if (
          !Buffer.isBuffer(b) ||
          b.length < 8 ||
          b.subarray(0, 5).toString() !== '%PDF-'
        ) {
          return bad(res, 'ต้องเป็นไฟล์ PDF (ไม่เกิน 30 MB)');
        }

        file = 'lib/' + crypto.randomUUID() + '.pdf';

        await storage.upload(file, b, 'application/pdf');
        uploaded = true;

        const result = await db.query(
          `INSERT INTO public.library
            (title, category, description, file, size, at, by_user)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id`,
          [
            title,
            category,
            description,
            file,
            b.length,
            Date.now(),
            req.user.id
          ]
        );

        await log(req.user, 'เพิ่มเอกสารคลังความรู้ ' + title);

        res.json({ ok: true, id: result.rows[0].id });
      } catch (error) {
        if (uploaded && file) {
          try {
            await storage.remove([file]);
          } catch {}
        }

        console.error('Library upload error:', error.message);
        res.status(500).json({ error: 'อัปโหลดเอกสารไม่สำเร็จ' });
      }
    }
  );

  app.get('/api/library/:id/file', auth(), async (req, res) => {
    try {
      const result = await db.query(
        'SELECT file, title FROM public.library WHERE id = $1',
        [req.params.id]
      );

      const doc = result.rows[0];

      if (!doc) return res.sendStatus(404);

      const buffer = await storage.download(doc.file);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `inline; filename="document.pdf"; filename*=UTF-8''${encodeURIComponent(doc.title)}.pdf`
      );
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(buffer);
    } catch (error) {
      console.error('Library download error:', error.message);
      res.status(500).json({ error: 'เปิดเอกสารไม่สำเร็จ' });
    }
  });

  app.post('/api/library/:id/delete', auth('admin'), async (req, res) => {
    try {
      const result = await db.query(
        'SELECT * FROM public.library WHERE id = $1',
        [req.params.id]
      );

      const doc = result.rows[0];

      if (!doc) return bad(res, 'ไม่พบเอกสาร');

      const client = await db.getClient();

      try {
        await client.query('BEGIN');

        await client.query(
          'DELETE FROM public.library WHERE id = $1',
          [doc.id]
        );

        await log(
          req.user,
          'ลบเอกสารคลังความรู้ ' + doc.title,
          client
        );

        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }

      try {
        await storage.remove([doc.file]);
      } catch (error) {
        console.error('Storage cleanup error:', error.message);
      }

      res.json({ ok: true });
    } catch (error) {
      console.error('Library delete error:', error.message);
      res.status(500).json({ error: 'ลบเอกสารไม่สำเร็จ' });
    }
  });
};