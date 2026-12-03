import {
  addDoc,
  collection,
  getDocs,
  orderBy,
  query,
  Timestamp,
} from 'firebase/firestore';
import { Platform } from 'react-native';
import { auth, db } from '@/firebase';

// ─── Types ────────────────────────────────────────────────────────────────────

export type CalendarEvent = {
  id: string;
  title: string;
  description?: string;
  location?: string;
  startDate: Timestamp;
  endDate: Timestamp;
  createdAt?: Timestamp;
  createdBy?: string; // admin uid
};

export type GardeningSlot = {
  id: string;
  title: string;
  description?: string;
  plot?: string; // e.g. "Plot A3"
  date: Timestamp;
  createdAt?: Timestamp;
};

// ─── Events (admin creates, users read) ───────────────────────────────────────

// Set EXPO_PUBLIC_BACKEND_URL to the deployed backend (or your computer's LAN IP when testing on a phone).
const defaultBackendHost = Platform.OS === 'android' ? 'http://10.0.2.2:5000' : 'http://localhost:5000';
const BACKEND_URL = (process.env.EXPO_PUBLIC_BACKEND_URL ?? defaultBackendHost).replace(/\/$/, '');

type SupabaseEventRow = {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  start_date: string;
  end_date: string;
  created_at: string;
  created_by: string | null;
};

export async function listEvents(): Promise<CalendarEvent[]> {
  const res = await fetch(`${BACKEND_URL}/api/calendars/events?all=true`);
  if (!res.ok) throw new Error(`Could not load calendar events (${res.status})`);
  const body: { events: SupabaseEventRow[] } = await res.json();
  return body.events.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description ?? undefined,
    location: row.location ?? undefined,
    startDate: Timestamp.fromDate(new Date(row.start_date)),
    endDate: Timestamp.fromDate(new Date(row.end_date)),
    createdAt: Timestamp.fromDate(new Date(row.created_at)),
    createdBy: row.created_by ?? undefined,
  }));
}

export async function listUpcomingEvents(): Promise<CalendarEvent[]> {
  const now = Date.now();
  return (await listEvents()).filter((event) => event.startDate.toMillis() >= now);
}

export async function createEvent(
  data: Omit<CalendarEvent, 'id' | 'createdAt'>
): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to create events');
  const token = await user.getIdToken();
  const res = await fetch(`${BACKEND_URL}/api/calendars/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      title: data.title,
      description: data.description,
      location: data.location,
      startDate: data.startDate.toDate().toISOString(),
      endDate: data.endDate.toDate().toISOString(),
    }),
  });
  if (!res.ok) {
    const body: { error?: string } = await res.json();
    throw new Error(body.error || `Could not create calendar event (${res.status})`);
  }
  const body: { id: string } = await res.json();
  return body.id;
}

// ─── Gardening ────────────────────────────────────────────────────────────────

const GARDENING_COLLECTION = 'gardeningSlots';

export async function listGardeningSlots(): Promise<GardeningSlot[]> {
  const q = query(
    collection(db, GARDENING_COLLECTION),
    orderBy('date', 'asc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<GardeningSlot, 'id'>) }));
}

/** Admin only */
export async function createGardeningSlot(
  data: Omit<GardeningSlot, 'id' | 'createdAt'>
): Promise<string> {
  const ref = await addDoc(collection(db, GARDENING_COLLECTION), {
    ...data,
    createdAt: Timestamp.now(),
  });
  return ref.id;
}