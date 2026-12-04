/**
 * VillageHub calendar synchronization
 *
 * Syncs confirmed mobile clinics from Supabase to Firestore calendarEvents.
 * Repeated runs update the same Firestore document; changes and cancellations
 * are reflected on the calendar. Unconfirmed clinics are never published.
 *
 * Requires: npm install firebase-admin @supabase/supabase-js luxon
 * Supabase mobile_clinics columns: synced_to_firebase_at (timestamptz),
 * firebase_event_id (text).
 *
 * IMPORTANT: The HTTP routes invoking this class must be authenticated.
 */

const admin = require('firebase-admin');
const { DateTime } = require('luxon');

const CLINIC_TIME_ZONE = 'America/Los_Angeles';
const COLLECTION = 'calendarEvents';

class CalendarSync {
  constructor(firebaseApp, supabaseClient) {
    this.db = admin.firestore(firebaseApp);
    this.supabase = supabaseClient;
  }

  eventDocumentId(clinicId) {
    return `mobile-clinic-${clinicId}`;
  }

  parseDateTime(dateStr, timeStr) {
    if (!dateStr || !timeStr) {
      throw new Error('Clinic date and time must both be provided before publishing');
    }

    // Supabase time columns may return HH:mm:ss instead of HH:mm.
    const dateText = String(dateStr);
    const timeText = String(timeStr);
    const dateTime = DateTime.fromISO(`${dateText}T${timeText}`, {
      zone: CLINIC_TIME_ZONE,
      setZone: false,
    });

    if (!dateTime.isValid) {
      throw new Error(`Invalid clinic date/time (${dateText} ${timeText}): ${dateTime.invalidExplanation || dateTime.invalidReason}`);
    }

    // Refuse normalized/nonexistent local times, e.g. during the DST jump.
    if (dateTime.toFormat('yyyy-MM-dd') !== dateText ||
        dateTime.toFormat('HH:mm') !== timeText.slice(0, 5)) {
      throw new Error(`Nonexistent or invalid local clinic time: ${dateText} ${timeText}`);
    }

    return admin.firestore.Timestamp.fromDate(dateTime.toJSDate());
  }

  transformClinicToEvent(clinic) {
    if (clinic.status !== 'confirmed') {
      throw new Error('Only confirmed clinics can be published');
    }

    const {
      id, clinic_name, clinic_date, start_time, end_time,
      location, services, insurance_required, eligibility_notes,
    } = clinic;

    const startDate = this.parseDateTime(clinic_date, start_time);
    const endDate = this.parseDateTime(clinic_date, end_time);

    if (endDate.toMillis() <= startDate.toMillis()) {
      throw new Error('Clinic end time must be after start time on the same date');
    }

    const descriptionParts = [];

    if (Array.isArray(services) && services.length) {
      descriptionParts.push(`Services: ${services.join(', ')}`);
    }

    if (eligibility_notes) {
      descriptionParts.push(`Eligibility: ${eligibility_notes}`);
    }

    if (insurance_required !== null && insurance_required !== undefined) {
      descriptionParts.push(`Insurance: ${insurance_required ? 'Required' : 'Not required'}`);
    }

    return {
      title: clinic_name || 'Mobile Clinic',
      description: descriptionParts.join('\n'),
      location: location || '',
      startDate,
      endDate,
      createdBy: 'email-automation',
      sourceClinicId: id,
      sourceStatus: 'confirmed',
    };
  }

  async getApprovedClinics() {
    // Sync ALL confirmed clinics, not just never-synced ones.
    // That way edits propagate on the next sync run.
    const { data, error } = await this.supabase
      .from('mobile_clinics')
      .select('*')
      .eq('status', 'confirmed')
      .order('clinic_date', { ascending: true });

    if (error) {
      throw new Error(`Supabase query failed: ${error.message}`);
    }

    return data || [];
  }

  async getUnconfirmedPreviouslySyncedClinics() {
    // Remove previously published clinics that are no longer confirmed.
    const { data, error } = await this.supabase
      .from('mobile_clinics')
      .select('*')
      .neq('status', 'confirmed')
      .not('firebase_event_id', 'is', null);

    if (error) {
      throw new Error(`Supabase query failed: ${error.message}`);
    }

    return data || [];
  }

  async removeClinicFromFirebase(clinic) {
    const clinicId = clinic.id;
    const documentId = this.eventDocumentId(clinicId);

    // Delete deterministic document.
    await this.db.collection(COLLECTION).doc(documentId).delete();

    // Delete any older random-ID document.
    if (clinic.firebase_event_id &&
        clinic.firebase_event_id !== documentId) {
      await this.db
        .collection(COLLECTION)
        .doc(clinic.firebase_event_id)
        .delete();
    }

    const { error } = await this.supabase
      .from('mobile_clinics')
      .update({
        synced_to_firebase_at: null,
        firebase_event_id: null,
      })
      .eq('id', clinicId);

    if (error) {
      throw new Error(`Failed to clear sync status: ${error.message}`);
    }

    return {
      success: true,
      clinicId,
      action: 'removed',
    };
  }

  async syncClinicToFirebase(clinic) {
    try {
      if (clinic.status !== 'confirmed') {
        return await this.removeClinicFromFirebase(clinic);
      }

      const event = this.transformClinicToEvent(clinic);
      const documentId = this.eventDocumentId(clinic.id);
      const eventRef = this.db.collection(COLLECTION).doc(documentId);

      // Preserve createdAt across updates.
      const existing = await eventRef.get();
      const now = admin.firestore.Timestamp.now();

      await eventRef.set({
        ...event,
        createdAt: existing.exists
          ? (existing.data().createdAt || now)
          : now,
        updatedAt: now,
      });

      // Clean up older random-ID document.
      if (clinic.firebase_event_id &&
          clinic.firebase_event_id !== documentId) {
        await this.db
          .collection(COLLECTION)
          .doc(clinic.firebase_event_id)
          .delete();
      }

      const { data, error } = await this.supabase
        .from('mobile_clinics')
        .update({
          synced_to_firebase_at: new Date().toISOString(),
          firebase_event_id: documentId,
        })
        .eq('id', clinic.id)
        .eq('status', 'confirmed')
        .select('id');

      if (error) {
        throw new Error(`Failed to update sync status: ${error.message}`);
      }

      if (!data || data.length === 0) {
        // Status may have changed while syncing.
        await eventRef.delete();
        throw new Error('Clinic is no longer confirmed');
      }

      return {
        success: true,
        clinicId: clinic.id,
        firebaseEventId: documentId,
        clinic_name: clinic.clinic_name,
        action: existing.exists ? 'updated' : 'created',
      };
    } catch (err) {
      return {
        success: false,
        clinicId: clinic.id,
        clinic_name: clinic.clinic_name,
        error: err.message,
      };
    }
  }

  async syncAll() {
    console.log('[CalendarSync] Starting sync...');

    try {
      const [confirmed, unpublished] = await Promise.all([
        this.getApprovedClinics(),
        this.getUnconfirmedPreviouslySyncedClinics(),
      ]);

      const clinics = [...confirmed, ...unpublished];
      const synced = [];
      const failed = [];

      for (const clinic of clinics) {
        const result = await this.syncClinicToFirebase(clinic);

        if (result.success) {
          synced.push(result);
        } else {
          failed.push(result);
        }
      }

      console.log(
        `[CalendarSync] Complete: ${synced.length} successful, ${failed.length} failed`
      );

      return {
        success: failed.length === 0,
        synced,
        failed,
        message: `Processed ${synced.length} clinic(s), ${failed.length} failed`,
      };
    } catch (err) {
      console.error('[CalendarSync] Error:', err);

      return {
        success: false,
        synced: [],
        failed: [],
        error: err.message,
      };
    }
  }

  async syncByIds(clinicIds) {
    try {
      if (!Array.isArray(clinicIds) || clinicIds.length === 0) {
        throw new Error('clinicIds must be a non-empty array');
      }

      const { data, error } = await this.supabase
        .from('mobile_clinics')
        .select('*')
        .in('id', clinicIds);

      if (error) {
        throw new Error(`Supabase query failed: ${error.message}`);
      }

      const synced = [];
      const failed = [];

      for (const clinic of data || []) {
        const result = await this.syncClinicToFirebase(clinic);

        if (result.success) {
          synced.push(result);
        } else {
          failed.push(result);
        }
      }

      return {
        success: failed.length === 0,
        synced,
        failed,
        message: `Processed ${synced.length} clinic(s), ${failed.length} failed`,
      };
    } catch (err) {
      console.error('[CalendarSync] Error:', err);

      return {
        success: false,
        synced: [],
        failed: [],
        error: err.message,
      };
    }
  }
}

module.exports = CalendarSync;
