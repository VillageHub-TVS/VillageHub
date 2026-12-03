/**
 * VillageHub Backend Server
 * 
 * API endpoints and utilities for:
 * - Calendar event synchronization from email-extracted mobile clinics
 * - Admin operations for calendar management
 */

const express = require('express');
const cors = require('cors');
const admin = require('firebase-admin');
const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const CalendarSync = require('./calendar-sync');

// ─── Initialization ───────────────────────────────────────────────────────────

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Firebase Admin SDK initialization
let firebaseApp;
try {
  if (admin.apps.length === 0) {
    // Initialize with service account from environment
    const serviceAccount = {
      type: 'service_account',
      project_id: process.env.FIREBASE_PROJECT_ID,
      private_key_id: process.env.FIREBASE_PRIVATE_KEY_ID,
      private_key: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      client_email: process.env.FIREBASE_CLIENT_EMAIL,
      client_id: process.env.FIREBASE_CLIENT_ID,
      auth_uri: 'https://accounts.google.com/o/oauth2/auth',
      token_uri: 'https://oauth2.googleapis.com/token',
      auth_provider_x509_cert_url: 'https://www.googleapis.com/oauth2/v1/certs',
      client_x509_cert_url: process.env.FIREBASE_CLIENT_X509_CERT_URL,
    };

    firebaseApp = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  } else {
    firebaseApp = admin.app();
  }
  console.log('✓ Firebase initialized');
} catch (err) {
  console.error('✗ Firebase initialization failed:', err.message);
  console.error('  Make sure FIREBASE_* environment variables are set in backend/.env');
  process.exit(1);
}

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
const calendarSync = new CalendarSync(firebaseApp, supabase);

// ─── Health Check ───────────────────────────────────────────────────────────

app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'VillageHub backend is running' });
});

// ─── Calendar Sync Endpoints ────────────────────────────────────────────────

/**
 * GET /api/calendars/sync
 * Sync all approved mobile clinics from Supabase to Firebase
 * 
 * Query params:
 *   - dry_run: true/false (default: false) - preview changes without saving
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
    
    if (dryRun) {
      console.log('[API] Dry run requested for calendar sync');
      // In dry run, just fetch and show what would be synced
      const { data, error } = await supabase
        .from('mobile_clinics')
        .select('*')
        .eq('status', 'approved')
        .is('synced_to_firebase_at', null);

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

    const result = await calendarSync.syncAll();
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
 * List clinics pending sync to Firebase
 */
app.get('/api/calendars/sync/pending', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('mobile_clinics')
      .select('*')
      .eq('status', 'approved')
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

app.listen(PORT, () => {
  console.log(`\n VillageHub backend listening on port ${PORT}`);
  console.log(`   Health check: GET http://localhost:${PORT}/health`);
  console.log(`   Sync all clinics: GET http://localhost:${PORT}/api/calendars/sync`);
  console.log(`   Pending clinics: GET http://localhost:${PORT}/api/calendars/sync/pending`);
  console.log(`\n`);
});

module.exports = app;
