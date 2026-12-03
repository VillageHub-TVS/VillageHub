const express = require('express');

function calendarEventsRouter(supabase, verifyIdToken, parseDays) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    try {
      let from;
      let to;
      if (req.query.all !== 'true') {
        if (req.query.from !== undefined && typeof req.query.from !== 'string') {
          return res.status(400).json({ success: false, error: 'Invalid "from" date' });
        }
        from = req.query.from === undefined ? new Date() : new Date(req.query.from);
        if (Number.isNaN(from.getTime())) {
          return res.status(400).json({ success: false, error: 'Invalid "from" date' });
        }
        to = new Date(from.getTime() + parseDays(req.query.days) * 24 * 60 * 60 * 1000);
      }

      const events = [];
      let count;
      do {
        let query = supabase
          .from('calendar_events')
          .select('id, title, description, location, start_date, end_date, created_at, created_by', { count: 'exact' });
        if (from && to) {
          query = query.gte('end_date', from.toISOString()).lte('start_date', to.toISOString());
        }
        const { data, error, count: total } = await query
          .order('start_date', { ascending: true })
          .order('id', { ascending: true })
          .range(events.length, events.length + 999);
        if (error) throw error;
        if (!data || total == null || (data.length === 0 && events.length < total)) {
          throw new Error('Incomplete calendar events response');
        }
        events.push(...data);
        count = total;
      } while (events.length < count);
      return res.json({ success: true, events });
    } catch (err) {
      console.error('[CalendarEvents] Failed to list events:', err);
      return res.status(500).json({ success: false, error: 'Could not load calendar events' });
    }
  });

  router.post('/', async (req, res) => {
    const match = /^Bearer (.+)$/.exec(req.get('Authorization') || '');
    if (!match) return res.status(401).json({ success: false, error: 'Sign in required' });

    let identity;
    try {
      identity = await verifyIdToken(match[1]);
    } catch (err) {
      console.error('[CalendarEvents] Token verification failed:', err);
      return res.status(401).json({ success: false, error: 'Invalid sign-in token' });
    }

    try {
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('id, role, is_admin')
        .eq('id', identity.uid)
        .maybeSingle();
      if (userError) throw userError;
      if (!user || (user.role !== 'admin' && user.is_admin !== true)) {
        return res.status(403).json({ success: false, error: 'Admin access required' });
      }

      const { title, description, location, startDate, endDate } = req.body || {};
      if (typeof title !== 'string' || !title.trim() ||
          (description != null && typeof description !== 'string') ||
          (location != null && typeof location !== 'string') ||
          typeof startDate !== 'string' || typeof endDate !== 'string') {
        return res.status(400).json({ success: false, error: 'Invalid event fields' });
      }
      const start = new Date(startDate);
      const end = new Date(endDate);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
        return res.status(400).json({ success: false, error: 'Invalid event dates' });
      }

      const { data, error } = await supabase
        .from('calendar_events')
        .insert({
          title: title.trim(),
          description: description ?? null,
          location: location ?? null,
          start_date: start.toISOString(),
          end_date: end.toISOString(),
          created_by: identity.uid,
        })
        .select('id')
        .single();
      if (error) throw error;
      return res.status(201).json({ success: true, id: data.id });
    } catch (err) {
      console.error('[CalendarEvents] Failed to create event:', err);
      return res.status(500).json({ success: false, error: 'Could not create calendar event' });
    }
  });

  return router;
}

module.exports = calendarEventsRouter;
