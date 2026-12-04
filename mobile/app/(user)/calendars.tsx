import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { router, Tabs } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, LayoutAnimation, Modal, Platform, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { listEvents, listGardeningSlots } from '@/services/calendarService';
import { listBooking } from '@/services/roomBookingService';
import { useAuth } from '@/state/auth';

const cream = '#F5F3D7';
const forest = '#367B68';
const ink = '#294E40';
const muted = '#546C5F';
const line = '#B4C2A9';
const defaultCategories = ['Community', 'Personal', 'Wellness'];
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const accents = ['#678C73', '#B56D54', '#B5933B'];

type Entry = {
  id: string;
  title: string;
  category: string;
  start: number;
  end?: number;
  location?: string;
  description?: string;
  local?: boolean;
};
type Draft = { title: string; date: string; time: string; location: string; category: string };
type Sheet = { kind: 'form'; entry?: Entry } | { kind: 'options' | 'delete'; entry: Entry };
type CalendarBooking = {
  id: string;
  title?: string;
  reservedSpot?: string;
  site?: string;
  description?: string;
  category?: string;
  checkIn?: unknown;
  checkOut?: unknown;
};

const pad = (value: number) => String(value).padStart(2, '0');
const dateLabel = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleDateString('en-US', options);
const dateKey = (date: Date) => [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
const timeKey = (date: Date) => [pad(date.getHours()), pad(date.getMinutes())].join(':');
const normalizeCategory = (value: string) => value.trim().toLowerCase();

function categoryColor(category: string) {
  const name = normalizeCategory(category);
  const known = defaultCategories.findIndex((item) => normalizeCategory(item) === name);
  const index = known >= 0 ? known : Array.from(name).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return accents[index % accents.length];
}

function milliseconds(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'object' && value && 'seconds' in value && typeof value.seconds === 'number') {
    return value.seconds * 1000;
  }
  return typeof value === 'string' ? Date.parse(value) : NaN;
}

function touchesDate(entry: Entry, date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
  return entry.start < next && (entry.end && entry.end > entry.start ? entry.end > start : entry.start >= start);
}

function distinctCategories(names: string[]) {
  const unique = new Map<string, string>();
  for (const name of names) {
    const key = normalizeCategory(name);
    if (key && !unique.has(key)) unique.set(key, name.trim());
  }
  return [...unique.values()];
}

function entryTime(entry: Entry, date: Date) {
  const format = (value: number) => new Date(value).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (dateKey(new Date(entry.start)) !== dateKey(date)) {
    return entry.end && dateKey(new Date(entry.end)) === dateKey(date) ? 'Until ' + format(entry.end) : 'Continues today';
  }
  return entry.end && dateKey(new Date(entry.end)) === dateKey(date)
    ? format(entry.start) + ' – ' + format(entry.end)
    : format(entry.start);
}

function dateFromDraft(draft: Draft) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date) || !/^\d{2}:\d{2}$/.test(draft.time)) return null;
  const date = new Date(draft.date + 'T' + draft.time + ':00');
  return Number.isFinite(date.getTime()) && dateKey(date) === draft.date && timeKey(date) === draft.time ? date : null;
}

function IconButton({ icon, label, onPress, filled = false }: {
  icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; filled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={[styles.iconButton, filled && styles.filledIcon]}>
      <Ionicons name={icon} size={22} color={filled ? cream : ink} />
    </Pressable>
  );
}

function MonthCalendar({ selected, entries, select }: { selected: Date; entries: Entry[]; select: (date: Date) => void }) {
  const year = selected.getFullYear();
  const month = selected.getMonth();
  const first = new Date(year, month, 1);
  const days = new Date(year, month + 1, 0).getDate();
  const weekCount = Math.ceil((first.getDay() + days) / 7);
  const move = (offset: number) => {
    const lastDay = new Date(year, month + offset + 1, 0).getDate();
    select(new Date(year, month + offset, Math.min(selected.getDate(), lastDay)));
  };
  return (
    <View style={styles.calendar}>
      <View style={styles.monthHeader}>
        <IconButton icon="chevron-back" label="Previous month" onPress={() => move(-1)} />
        <Text accessibilityRole="header" style={styles.monthTitle}>{dateLabel(first, { month: 'long', year: 'numeric' })}</Text>
        <IconButton icon="chevron-forward" label="Next month" onPress={() => move(1)} />
        <Pressable accessibilityRole="button" style={styles.today} onPress={() => select(new Date())}>
          <Text style={styles.todayText}>Today</Text>
        </Pressable>
      </View>
      <View style={styles.week}>
        {weekdays.map((day) => <Text key={day} style={[styles.dayColumn, styles.weekday]}>{day.toUpperCase()}</Text>)}
      </View>
      {Array.from({ length: weekCount }, (_, week) => (
        <View key={week} style={styles.week}>
          {weekdays.map((_, column) => {
            const date = new Date(year, month, week * 7 + column - first.getDay() + 1);
            const active = dateKey(date) === dateKey(selected);
            const categories = distinctCategories(entries.filter((entry) => touchesDate(entry, date)).map((entry) => entry.category));
            return (
              <View key={column} style={styles.dayColumn}>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: active }}
                  accessibilityLabel={dateLabel(date, { dateStyle: 'full' }) + (categories.length ? ', ' + categories.join(', ') : '')}
                  onPress={() => select(date)}
                  style={({ pressed }) => [styles.day, pressed && styles.pressedDay, active && styles.selectedDay]}>
                  <Text style={[styles.dayNumber, date.getMonth() !== month && styles.outsideDay, active && styles.selectedDayText]}>
                    {date.getDate()}
                  </Text>
                  <View style={styles.dots}>{categories.slice(0, 4).map((category) => (
                    <View key={category} style={[styles.dot, { backgroundColor: categoryColor(category) }]} />
                  ))}</View>
                </Pressable>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function CategoryPills({ categories, selected, select, dark = false }: {
  categories: string[]; selected: string; select: (category: string) => void; dark?: boolean;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
      {categories.map((category) => {
        const active = normalizeCategory(category) === normalizeCategory(selected);
        return (
          <Pressable key={category} accessibilityRole="button" accessibilityState={{ selected: active }}
            onPress={() => select(category)} style={[styles.pill, active && (dark ? styles.lightPill : styles.darkPill)]}>
            <Text style={[styles.filterText, (dark !== active) && styles.lightText]}>{category}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function EventCard({ entry, date, open }: { entry: Entry; date: Date; open: () => void }) {
  return (
    <View style={[styles.event, { borderLeftColor: categoryColor(entry.category) }]}>
      <View style={styles.eventBody}>
        <Text style={styles.detail}>{entryTime(entry, date)}</Text>
        <Text style={styles.eventTitle}>{entry.title}</Text>
        {!!entry.location && <View style={styles.location}>
          <Ionicons name="location-outline" color={forest} size={13} />
          <Text style={styles.detail}>{entry.location}</Text>
        </View>}
        <View style={styles.categoryLabel}>
          <View style={[styles.dot, { backgroundColor: categoryColor(entry.category) }]} />
          <Text style={styles.categoryText}>{entry.category}</Text>
        </View>
      </View>
      <IconButton icon="ellipsis-horizontal" label={'Options for ' + entry.title} onPress={open} />
    </View>
  );
}

function Action({ label, onPress, secondary = false, disabled = false }: {
  label: string; onPress: () => void; secondary?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
      style={[styles.action, secondary && styles.secondary, disabled && styles.disabled]} onPress={onPress}>
      <Text style={[styles.actionText, secondary && styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}

function CalendarScreen({ uid, name }: { uid: string; name: string }) {
  const key = 'resident-calendar:' + uid;
  const [date, setDate] = useState(() => new Date(2025, 9, 17));
  const [filter, setFilter] = useState('All');
  const [shared, setShared] = useState<Entry[]>([]);
  const [personal, setPersonal] = useState<Entry[]>([]);
  const [personalReady, setPersonalReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [draft, setDraft] = useState<Draft>({ title: '', date: '', time: '', location: '', category: 'Personal' });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [events, bookings, garden] = await Promise.allSettled([
      listEvents(), listBooking() as Promise<CalendarBooking[]>, listGardeningSlots(),
    ]);
    const next: Entry[] = [];
    if (events.status === 'fulfilled') next.push(...events.value.map((event) => ({
      id: 'event:' + event.id, title: event.title, location: event.location, description: event.description,
      start: milliseconds(event.startDate), end: milliseconds(event.endDate), category: event.category?.trim() || 'Community',
    })));
    if (bookings.status === 'fulfilled') next.push(...bookings.value.map((booking) => ({
      id: 'booking:' + booking.id, title: booking.title || booking.reservedSpot || 'Booking',
      location: [booking.site, booking.reservedSpot].filter(Boolean).join(' · '), description: booking.description,
      start: milliseconds(booking.checkIn), end: milliseconds(booking.checkOut), category: booking.category?.trim() || 'Bookings',
    })));
    if (garden.status === 'fulfilled') next.push(...garden.value.map((slot) => ({
      id: 'garden:' + slot.id, title: slot.title, location: slot.plot, description: slot.description,
      start: milliseconds(slot.date), category: slot.category?.trim() || 'Gardening',
    })));
    setShared((previous) => {
      const failed = [events.status === 'rejected' && 'event:', bookings.status === 'rejected' && 'booking:', garden.status === 'rejected' && 'garden:'];
      return [...previous.filter((entry) => failed.some((prefix) => prefix && entry.id.startsWith(prefix))),
        ...next.filter((entry) => Number.isFinite(entry.start))];
    });
    setLoadError([events, bookings, garden].some((result) => result.status === 'rejected'));
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(key).then((value) => {
      if (!active) return;
      const stored = value ? JSON.parse(value) : [];
      if (!Array.isArray(stored)) throw new Error('Invalid local calendar data');
      setPersonal(stored);
      setPersonalReady(true);
    }).catch(() => { if (active) setStorageError(true); });
    return () => { active = false; };
  }, [key]);

  const entries = useMemo(() => [...shared, ...personal].sort((a, b) => a.start - b.start), [shared, personal]);
  const categories = useMemo(() => distinctCategories([...defaultCategories, ...entries.map((entry) => entry.category)]), [entries]);
  const visible = entries.filter((entry) => touchesDate(entry, date)
    && (filter === 'All' || normalizeCategory(entry.category) === normalizeCategory(filter)));

  function selectDate(next: Date) {
    LayoutAnimation.configureNext({ duration: 170, update: { type: LayoutAnimation.Types.easeInEaseOut } });
    setDate(next);
  }

  function openForm(entry?: Entry) {
    setFormError('');
    const start = entry ? new Date(entry.start) : date;
    setDraft({ title: entry?.title ?? '', date: dateKey(start), time: entry ? timeKey(start) : '09:00',
      location: entry?.location ?? '', category: entry?.category ?? (filter === 'All' ? 'Personal' : filter) });
    setSheet({ kind: 'form', entry });
  }

  async function persist(next: Entry[], selected?: Date, category?: string) {
    setSaving(true);
    setFormError('');
    try {
      await AsyncStorage.setItem(key, JSON.stringify(next));
      setPersonal(next);
      if (selected) selectDate(selected);
      if (category && filter !== 'All') setFilter(category);
      setSheet(null);
    } catch {
      setFormError('Could not save your calendar. Try again.');
    } finally {
      setSaving(false);
    }
  }

  function save() {
    if (sheet?.kind !== 'form' || saving) return;
    const start = dateFromDraft(draft);
    if (!draft.title.trim() || !start) {
      setFormError('Enter a title, a valid date (YYYY-MM-DD), and a time (HH:MM).');
      return;
    }
    const existing = sheet.entry;
    const entry: Entry = { id: existing?.id ?? 'local:' + Date.now(), local: true,
      title: draft.title.trim(), start: start.getTime(), location: draft.location.trim(), category: draft.category };
    void persist([...personal.filter((item) => item.id !== entry.id), entry], start, entry.category);
  }

  const close = () => { if (!saving) setSheet(null); };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <Tabs.Screen options={{ headerShown: false, tabBarStyle: { display: 'none' } }} />
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={forest} />}>
        <Pressable accessibilityRole="button" onPress={() => router.navigate('/(user)/userDashboard')} style={styles.back}>
          <Ionicons name="chevron-back" size={16} color={ink} /><Text style={styles.detail}>Home</Text>
        </Pressable>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>YOUR SCHEDULE</Text>
            <Text accessibilityRole="header" style={styles.title}>Welcome{'\n'}{name}</Text>
          </View>
          {personalReady && <IconButton icon="add" label="Add an event" onPress={() => openForm()} filled />}
        </View>
        <MonthCalendar selected={date} entries={entries} select={selectDate} />
        {loadError && <Pressable accessibilityRole="button" onPress={load}><Text style={styles.detail}>Some shared events couldn’t load. Tap to retry.</Text></Pressable>}
        {storageError && <Text style={styles.detail}>Personal events couldn’t load on this device.</Text>}
        <View style={styles.schedule}>
          <Text style={[styles.eyebrow, styles.lightText]}>{dateLabel(date, { weekday: 'long' }).toUpperCase()}</Text>
          <Text accessibilityRole="header" style={styles.scheduleTitle}>{dateLabel(date, { month: 'long', day: 'numeric' })}</Text>
          <CategoryPills categories={['All', ...categories.filter((category) => normalizeCategory(category) !== 'all')]}
            selected={filter} select={setFilter} dark />
          {visible.map((entry) => <EventCard key={entry.id} entry={entry} date={date} open={() => {
            setFormError(''); setSheet({ kind: 'options', entry });
          }} />)}
          {!visible.length && (loading ? <ActivityIndicator color={cream} /> : (
            <View style={styles.empty}>
              <View style={styles.emptyIcon}><Ionicons name="calendar-outline" size={22} color={forest} /></View>
              <Text style={styles.emptyTitle}>Your day is open</Text>
              <Text style={styles.lightText}>Make a little room for something lovely</Text>
              {personalReady && <Pressable accessibilityRole="button" onPress={() => openForm()}>
                <Text style={styles.emptyLink}>Add an event</Text>
              </Pressable>}
            </View>
          ))}
          <View style={styles.legend}>{categories.map((category) => (
            <View key={category} style={styles.legendItem}>
              <View style={[styles.dot, { backgroundColor: categoryColor(category) }]} />
              <Text style={styles.legendText}>{category}</Text>
            </View>
          ))}</View>
        </View>
      </ScrollView>
      <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={close}>
        <KeyboardAvoidingView style={styles.scrim} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SafeAreaView style={styles.sheet} edges={['bottom']}>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
              {sheet?.kind === 'form' && <>
                <View style={styles.monthHeader}>
                  <Text accessibilityRole="header" style={styles.sheetTitle}>{sheet.entry ? 'Edit event' : 'Add an event'}</Text>
                  <IconButton icon="close" label="Close event form" onPress={close} />
                </View>
                <Text style={styles.detail}>Saved to your calendar on this device.</Text>
                {(['title', 'date', 'time', 'location'] as const).map((field) => {
                  const labels = { title: 'Event title', date: 'Date (YYYY-MM-DD)', time: 'Time (HH:MM)', location: 'Location' };
                  return <View key={field} style={styles.field}>
                    <Text style={styles.eyebrow}>{labels[field]}</Text>
                    <TextInput accessibilityLabel={labels[field]} value={draft[field]} editable={!saving}
                      style={styles.input} onChangeText={(value) => setDraft((previous) => ({ ...previous, [field]: value }))} />
                  </View>;
                })}
                <Text style={styles.eyebrow}>CATEGORY</Text>
                <CategoryPills categories={categories} selected={draft.category}
                  select={(category) => setDraft((previous) => ({ ...previous, category }))} />
                {!!formError && <Text accessibilityRole="alert" style={styles.error}>{formError}</Text>}
                <Action label={saving ? 'Saving…' : 'Save event'} onPress={save} disabled={saving} />
                <Action label="Cancel" onPress={close} secondary disabled={saving} />
              </>}
              {sheet?.kind === 'options' && <>
                <Text style={styles.eyebrow}>EVENT OPTIONS</Text>
                <Text accessibilityRole="header" style={styles.sheetTitle}>{sheet.entry.title}</Text>
                {!sheet.entry.local && <>
                  <Text style={styles.detail}>{sheet.entry.category} · Shared calendar</Text>
                  {!!sheet.entry.description && <Text style={styles.detail}>{sheet.entry.description}</Text>}
                </>}
                {sheet.entry.local && <>
                  <Action label="Edit event" onPress={() => openForm(sheet.entry)} />
                  <Action label="Delete event" onPress={() => setSheet({ kind: 'delete', entry: sheet.entry })} secondary />
                </>}
                <Action label="Close" onPress={close} secondary />
              </>}
              {sheet?.kind === 'delete' && <>
                <Text accessibilityRole="header" style={styles.sheetTitle}>Delete this event?</Text>
                <Text style={styles.detail}>This will remove {sheet.entry.title} from your schedule.</Text>
                {!!formError && <Text accessibilityRole="alert" style={styles.error}>{formError}</Text>}
                <Action label={saving ? 'Deleting…' : 'Delete event'} disabled={saving}
                  onPress={() => { void persist(personal.filter((entry) => entry.id !== sheet.entry.id)); }} />
                <Action label="Keep event" onPress={close} secondary disabled={saving} />
              </>}
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

export default function UserCalendars() {
  const { user, profile } = useAuth();
  if (!user) return null;
  return <CalendarScreen key={user.uid} uid={user.uid} name={profile?.name || user.displayName || 'Resident'} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: cream },
  content: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 22, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', minHeight: 34, gap: 3 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerText: { flex: 1, gap: 5 },
  eyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1, color: ink },
  title: { color: ink, fontSize: 33, fontWeight: '800', lineHeight: 36 },
  iconButton: { minWidth: 40, minHeight: 40, borderRadius: 22, justifyContent: 'center', alignItems: 'center' },
  filledIcon: { width: 46, height: 46, backgroundColor: forest },
  calendar: { borderColor: line, borderWidth: 1, borderRadius: 15, paddingHorizontal: 8, paddingBottom: 9 },
  monthHeader: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  monthTitle: { flex: 1, color: ink, fontSize: 16, fontWeight: '800' },
  today: { borderColor: line, borderWidth: 1, borderRadius: 18, paddingHorizontal: 10, paddingVertical: 6 },
  todayText: { color: ink, fontSize: 12, fontWeight: '700' },
  week: { flexDirection: 'row' },
  dayColumn: { flex: 1, alignItems: 'center' },
  weekday: { borderTopColor: line, borderTopWidth: 1, paddingVertical: 8, color: muted, fontSize: 9, fontWeight: '700', textAlign: 'center' },
  day: { width: '94%', minHeight: 42, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 10 },
  dayNumber: { color: ink, fontSize: 14, fontWeight: '600' },
  outsideDay: { color: '#758578' },
  pressedDay: { backgroundColor: '#E4E8CB' },
  selectedDay: { backgroundColor: forest },
  selectedDayText: { color: cream, fontWeight: '800' },
  dots: { minHeight: 5, flexDirection: 'row', gap: 3 },
  dot: { height: 6, width: 6, borderRadius: 3 },
  schedule: { padding: 14, borderRadius: 16, backgroundColor: forest, gap: 9 },
  scheduleTitle: { color: cream, fontSize: 27, fontWeight: '800' },
  filters: { flexDirection: 'row', gap: 4, alignItems: 'center', paddingVertical: 2 },
  pill: { paddingHorizontal: 9, paddingVertical: 8, borderRadius: 99 },
  lightPill: { backgroundColor: cream },
  darkPill: { backgroundColor: forest },
  filterText: { color: ink, fontSize: 12, fontWeight: '700' },
  lightText: { color: cream },
  event: { flexDirection: 'row', alignItems: 'flex-start', borderLeftWidth: 4, backgroundColor: '#F4F1D5', borderRadius: 10, padding: 9 },
  eventBody: { flex: 1, gap: 3 },
  eventTitle: { color: ink, fontSize: 16, fontWeight: '800' },
  detail: { color: muted, fontSize: 12, lineHeight: 17 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  categoryLabel: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 3, borderRadius: 10, backgroundColor: '#E6E9CF' },
  categoryText: { color: ink, fontSize: 10, fontWeight: '700' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 9, paddingTop: 4 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendText: { color: cream, fontSize: 10 },
  empty: { alignItems: 'center', paddingVertical: 22, gap: 9 },
  emptyIcon: { backgroundColor: cream, width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: cream, fontSize: 18, fontWeight: '800' },
  emptyLink: { color: cream, textDecorationLine: 'underline', fontWeight: '700', paddingVertical: 7 },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(41,78,64,0.48)' },
  sheet: { backgroundColor: cream, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '92%', width: '100%', maxWidth: 560, alignSelf: 'center' },
  sheetContent: { paddingHorizontal: 20, paddingVertical: 18, gap: 12 },
  sheetTitle: { flexShrink: 1, flexGrow: 1, color: ink, fontWeight: '800', fontSize: 23 },
  field: { gap: 5 },
  input: { minHeight: 44, borderWidth: 1, borderColor: line, borderRadius: 9, paddingHorizontal: 11, color: ink, backgroundColor: '#EFEDD1' },
  action: { minHeight: 43, backgroundColor: forest, borderRadius: 24, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 },
  actionText: { color: '#fff', fontWeight: '800' },
  secondary: { borderColor: line, borderWidth: 1, backgroundColor: cream },
  secondaryText: { color: ink },
  disabled: { opacity: 0.55 },
  error: { color: '#923B30', fontSize: 13 },
});
