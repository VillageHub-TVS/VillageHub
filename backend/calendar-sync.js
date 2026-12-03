/**
 * VillageHub calendar synchronization
 *
 * Publishes confirmed mobile clinics from Supabase `mobile_clinics` to the
 * Supabase `calendar_events` table. Repeated runs upsert the same row; changes
 * and cancellations are reflected on the calendar. Unconfirmed clinics are
 * never published.
 *
 * Requires: npm install @supabase/supabase-js luxon
 * Supabase mobile_clinics columns: synced_to_firebase_at (timestamptz),
 * firebase_event_id (text). The names are historical; they now record the
 * calendar_events id and the time of the last sync.
 *
 * IMPORTANT: The HTTP routes invoking this class must be authenticated.
 */

const { DateTime } = require('luxon');

const CLINIC_TIME_ZONE = 'America/Los_Angeles';
const TABLE = 'calendar_events';
const CLINIC_CREATED_BY = null; // calendar_events.created_by references users(id)
const DEFAULT_WINDOW_DAYS = 7;

class CalendarSync {
  constructor(supabaseClient) {
    this.supabase = supabaseClient;
  }

  eventDocumentId(clinicId) {
    return `mobile-clinic-${clinicId}`;
  }

  // Clinics from today through `days` days ahead, in the clinic time zone.
  syncWindow(days = DEFAULT_WINDOW_DAYS) {
    const today = DateTime.now().setZone(CLINIC_TIME_ZONE).startOf('day');
    return {
      from: today.toISODate(),
      to: today.plus({ days }).toISODate(),
    };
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

    return dateTime.toUTC();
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
      id: this.eventDocumentId(id),
      title: clinic_name || 'Mobile Clinic',
      description: descriptionParts.join('\n'),
      location: location || '',
      start_date: startDate.toISO(),
      end_date: endDate.toISO(),
      created_by: CLINIC_CREATED_BY,
    };
  }

  async getApprovedClinics({ days = DEFAULT_WINDOW_DAYS } = {}) {
    // Sync ALL confirmed clinics in the window, not just never-synced ones.
    // That way edits propagate on the next sync run.
    const { from, to } = this.syncWindow(days);
    const { data, error } = await this.supabase
      .from('mobile_clinics')
      .select('*')
      .eq('status', 'confirmed')
      .gte('clinic_date', from)
      .lte('clinic_date', to)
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

  async deleteEvent(eventId) {
    const { error } = await this.supabase.from(TABLE).delete().eq('id', eventId);

    if (error) {
      throw new Error(`Failed to delete calendar event: ${error.message}`);
    }
  }

  async removeClinicFromCalendar(clinic) {
    const clinicId = clinic.id;

    await this.deleteEvent(this.eventDocumentId(clinicId));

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

  async syncClinicToCalendar(clinic) {
    try {
      if (clinic.status !== 'confirmed') {
        return await this.removeClinicFromCalendar(clinic);
      }

      const event = this.transformClinicToEvent(clinic);

      const { data: existing, error: lookupError } = await this.supabase
        .from(TABLE)
        .select('id')
        .eq('id', event.id)
        .maybeSingle();

      if (lookupError) {
        throw new Error(`Failed to look up calendar event: ${lookupError.message}`);
      }

      // created_at is omitted so it is preserved across updates.
      const { error: upsertError } = await this.supabase
        .from(TABLE)
        .upsert(event, { onConflict: 'id' });

      if (upsertError) {
        throw new Error(`Failed to save calendar event: ${upsertError.message}`);
      }

      const { data, error } = await this.supabase
        .from('mobile_clinics')
        .update({
          synced_to_firebase_at: new Date().toISOString(),
          firebase_event_id: event.id,
        })
        .eq('id', clinic.id)
        .eq('status', 'confirmed')
        .select('id');

      if (error) {
        throw new Error(`Failed to update sync status: ${error.message}`);
      }

      if (!data || data.length === 0) {
        // Status may have changed while syncing.
        await this.deleteEvent(event.id);
        throw new Error('Clinic is no longer confirmed');
      }

      return {
        success: true,
        clinicId: clinic.id,
        calendarEventId: event.id,
        clinic_name: clinic.clinic_name,
        action: existing ? 'updated' : 'created',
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

  async syncAll({ days = DEFAULT_WINDOW_DAYS } = {}) {
    console.log('[CalendarSync] Starting sync...');

    try {
      const [confirmed, unpublished] = await Promise.all([
        this.getApprovedClinics({ days }),
        this.getUnconfirmedPreviouslySyncedClinics(),
      ]);

      const clinics = [...confirmed, ...unpublished];
      const synced = [];
      const failed = [];

      for (const clinic of clinics) {
        const result = await this.syncClinicToCalendar(clinic);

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
        const result = await this.syncClinicToCalendar(clinic);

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
