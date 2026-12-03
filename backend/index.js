/**
 * VillageHub Backend Server
 * 
 * API endpoints and utilities for:
 * - Calendar event synchronization from email-extracted mobile clinics
 * - Admin operations for calendar management
 */

const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');
const cron = require('node-cron');
const admin = require('firebase-admin');
require('dotenv').config();

const CalendarSync = require('./calendar-sync');
const calendarEventsRouter = require('./calendar-events');

// ─── Initialization ───────────────────────────────────────────────────────────

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Supabase initialization
let supabase;
try {
  supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SECRET_KEY
  );
  console.log('✓ Supabase initialized');
} catch (err) {
  console.error('✗ Supabase initialization failed:', err.message);
  process.exit(1);
}

// Calendar sync instance
const calendarSync = new CalendarSync(supabase);
const firebaseApp = admin.apps.length
  ? admin.app()
  : admin.initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID });

// ─── Health Check ───────────────────────────────────────────────────────────

app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'VillageHub backend is running' });
});

// ─── Calendar Sync Endpoints ────────────────────────────────────────────────

function parseDays(value) {
  const days = Number.parseInt(value, 10);
  return Number.isInteger(days) && days > 0 ? Math.min(days, 60) : 7;
}

app.use('/api/calendars/events', calendarEventsRouter(
  supabase,
  (token) => admin.auth(firebaseApp).verifyIdToken(token),
  parseDays
));

/**
 * GET /api/calendars/sync
 * Sync confirmed mobile clinics for the next week into Supabase calendar_events
 * 
 * Query params:
 *   - dry_run: true/false (default: false) - preview changes without saving
 *   - days: how many days ahead to sync (default: 7, max: 60)
 * 
 * Response:
 *   {
 *     success: boolean,
 *     synced: array of synced clinics,
 *     failed: array of failed syncs,
 *     message: string
 *   }
 */
app.get('/api/calendars/sync', async (req, res) => {
  try {
    const dryRun = req.query.dry_run === 'true';
    const days = parseDays(req.query.days);
    
    if (dryRun) {
      console.log('[API] Dry run requested for calendar sync');
      // In dry run, just fetch and show what would be synced
      const { from, to } = calendarSync.syncWindow(days);
      const { data, error } = await supabase
        .from('mobile_clinics')
        .select('*')
        .eq('status', 'confirmed')
        .gte('clinic_date', from)
        .lte('clinic_date', to)
        .order('clinic_date', { ascending: true });

      if (error) {
        throw error;
      }

      res.json({
        success: true,
        message: 'Dry run: Would sync the following clinics',
        clinics: data || [],
      });
      return;
    }

    const result = await calendarSync.syncAll({ days });
    res.json(result);
  } catch (err) {
    console.error('[API] Sync error:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * POST /api/calendars/sync/clinics
 * Sync specific clinics by ID
 * 
 * Request body:
 *   {
 *     clinicIds: ["id1", "id2", ...]
 *   }
 */
app.post('/api/calendars/sync/clinics', async (req, res) => {
  try {
    const { clinicIds } = req.body;

    if (!Array.isArray(clinicIds) || clinicIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'clinicIds must be a non-empty array',
      });
    }

    const result = await calendarSync.syncByIds(clinicIds);
    res.json(result);
  } catch (err) {
    console.error('[API] Sync error:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * GET /api/calendars/sync/pending
 * List confirmed clinics that have not been synced to the calendar yet
 */
app.get('/api/calendars/sync/pending', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('mobile_clinics')
      .select('*')
      .eq('status', 'confirmed')
      .is('synced_to_firebase_at', null)
      .order('clinic_date', { ascending: true });

    if (error) {
      throw error;
    }

    res.json({
      success: true,
      count: data?.length || 0,
      clinics: data || [],
    });
  } catch (err) {
    console.error('[API] Error:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

/**
 * GET /api/calendars/sync/status/:clinicId
 * Check sync status of a specific clinic
 */
app.get('/api/calendars/sync/status/:clinicId', async (req, res) => {
  try {
    const { clinicId } = req.params;

    const { data, error } = await supabase
      .from('mobile_clinics')
      .select('id, clinic_name, clinic_date, status, synced_to_firebase_at, firebase_event_id')
      .eq('id', clinicId)
      .single();

    if (error) {
      return res.status(404).json({
        success: false,
        error: 'Clinic not found',
      });
    }

    res.json({
      success: true,
      clinic: data,
    });
  } catch (err) {
    console.error('[API] Error:', err.message);
    res.status(500).json({
      success: false,
      error: err.message,
    });
  }
});

// ─── Error Handling ───────────────────────────────────────────────────────

app.use((req, res) => {
  res.status(404).json({
    error: 'Not found',
    path: req.path,
  });
});

app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: err.message,
  });
});

// ─── Startup ───────────────────────────────────────────────────────────────

// Keep the calendar current without a manual trigger (hourly, plus at startup).
if (process.env.CALENDAR_SYNC_CRON !== 'off') {
  const runScheduledSync = () =>
    calendarSync.syncAll().catch((err) => console.error('[CalendarSync] Scheduled sync failed:', err));
  cron.schedule('0 * * * *', runScheduledSync, { timezone: 'America/Los_Angeles' });
  runScheduledSync();
}

app.listen(PORT, () => {
  console.log(`\n VillageHub backend listening on port ${PORT}`);
  console.log(`   Health check: GET http://localhost:${PORT}/health`);
  console.log(`   Sync all clinics: GET http://localhost:${PORT}/api/calendars/sync`);
  console.log(`   Pending clinics: GET http://localhost:${PORT}/api/calendars/sync/pending`);
  console.log(`\n`);
});

module.exports = app;
