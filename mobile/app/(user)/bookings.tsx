import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Modal,
  TextInput,
  ScrollView,
  Alert,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  addBooking,
  deleteBooking,
  listUsersBookings,
  checkExactBookingConflict,
} from '@/services/roomBookingService';
import { listAllBookables, listTypesForBookable, type Bookable } from '@/services/bookableService';

const TEAL = '#007D70';
const DARK_TEAL = '#00564B';
const YELLOW = '#FFF8B5';
const BG = '#F7F5D0';
const SAGE = '#80B99F';
const BORDER = '#A9C8A0';

// ── Types ────────────────────────────────────────────────────────────────────

type Booking = {
  id: string;
  title: string;
  reservedSpot: string;
  description: string;
  site: string;
  user: string;
  checkIn: any;
  checkOut: any;
  approved: boolean;
  type: string;
  timeSlot?: string;
  category: string;
  isCompleted: boolean;
  createdAt: any;
};

const bookingTabs = ['all', 'pending', 'approved', 'declined'] as const;
type TabKey = (typeof bookingTabs)[number];

const TIME_SLOTS = [
  'Morning (8AM – 12PM)',
  'Afternoon (12PM – 4PM)',
  'Evening (4PM – 8PM)',
  'Full Day (8AM – 8PM)',
] as const;

// ── Helpers ──────────────────────────────────────────────────────────────────

function toDate(val: any): Date {
  if (!val) return new Date();
  if (val instanceof Date) return val;
  if (val?.seconds) return new Date(val.seconds * 1000);
  return new Date(val);
}

function formatBookingTime(booking: Booking): string {
  const start = toDate(booking.checkIn);
  const end = toDate(booking.checkOut);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const day = (date: Date) => date.toDateString() === tomorrow.toDateString()
    ? 'Tomorrow'
    : date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const time = (date: Date) => date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const endLabel = start.toDateString() === end.toDateString() ? time(end) : `${day(end)} ${time(end)}`;
  return `${day(start)} ${time(start)}–${endLabel}`;
}

// ── Inline Dropdown ───────────────────────────────────────────────────────────

type DropdownProps = {
  placeholder: string;
  value: string;
  options: string[];
  onSelect: (v: string) => void;
};

function Dropdown({ placeholder, value, options, onSelect }: DropdownProps) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable style={styles.dropdownTrigger} onPress={() => setOpen((o) => !o)}>
        <Text style={value ? styles.dropdownValue : styles.dropdownPlaceholder}>
          {value || placeholder}
        </Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={TEAL} />
      </Pressable>
      {open && (
        <View style={styles.dropdownList}>
          {options.length === 0 ? (
            <Text style={styles.dropdownEmpty}>No options available</Text>
          ) : (
            options.map((opt) => (
              <Pressable
                key={opt}
                style={[styles.dropdownOption, value === opt && styles.dropdownOptionActive]}
                onPress={() => { onSelect(opt); setOpen(false); }}>
                <Text style={[styles.dropdownOptionText, value === opt && styles.dropdownOptionTextActive]}>
                  {opt}
                </Text>
              </Pressable>
            ))
          )}
        </View>
      )}
    </View>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function Bookings() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const [modalVisible, setModalVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [bookables, setBookables] = useState<Bookable[]>([]);
  const [bookablesLoading, setBookablesLoading] = useState(true);
  const [bookablesError, setBookablesError] = useState<string | null>(null);

  const [types, setTypes] = useState<string[]>([]);
  const [typesLoading, setTypesLoading] = useState(false);

  const [fTitle, setFTitle]       = useState('');
  const [fRoom, setFRoom]         = useState('');
  const [fType, setFType]         = useState('');
  const [fTimeSlot, setFTimeSlot] = useState('');
  const [fDesc, setFDesc]         = useState('');
  const [fCheckIn, setFCheckIn]   = useState('');
  const [fCheckOut, setFCheckOut] = useState('');

  const roomOptions = [...new Set(bookables.map((b) => b.name))].sort();

  // ── Data fetching ──────────────────────────────────────────────────────────

  const fetchBookings = useCallback(async () => {
    try {
      setLoading(true);
      const data = await listUsersBookings();
      setBookings(data as Booking[]);
    } catch {
      Alert.alert('Error', 'Failed to load bookings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBookings();
    setBookablesLoading(true);
    setBookablesError(null);
    listAllBookables()
      .then((data) => {
        setBookables(data);
        if (data.length === 0) setBookablesError('No rooms found in Firebase. Check Firestore collection names and rules.');
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Unknown error';
        setBookablesError(`Failed to load rooms: ${msg}`);
      })
      .finally(() => setBookablesLoading(false));
  }, [fetchBookings]);

  // ── Derived data ───────────────────────────────────────────────────────────

  const filtered = bookings.filter((b) => {
    // Firestore currently distinguishes pending and approved only.
    if (activeTab === 'declined') return false;
    if (activeTab === 'pending')  return !b.approved;
    if (activeTab === 'approved') return b.approved;
    return true;
  });

  const approvedCount = bookings.filter((b) => b.approved).length;
  const pendingCount = bookings.length - approvedCount;

  // ── Actions ────────────────────────────────────────────────────────────────

  const handleAdd = async () => {
    if (!fTitle.trim() || !fRoom || !fType || !fTimeSlot || !fCheckIn || !fCheckOut) {
      Alert.alert('Required', 'Please fill in Title, Room, Type, Time Slot, and both dates.');
      return;
    }
    const checkIn  = new Date(fCheckIn  + 'T12:00:00');
    const checkOut = new Date(fCheckOut + 'T12:00:00');
    if (isNaN(checkIn.getTime()) || isNaN(checkOut.getTime())) {
      Alert.alert('Invalid date', 'Enter dates as YYYY-MM-DD.');
      return;
    }
    if (checkOut <= checkIn) {
      Alert.alert('Invalid dates', 'Check-out must be after check-in.');
      return;
    }
    try {
      setSubmitting(true);
      let isDuplicate = false;
      try {
        isDuplicate = await checkExactBookingConflict(fRoom, checkIn, checkOut, fTimeSlot);
      } catch { /* proceed if conflict check fails */ }
      if (isDuplicate) {
        Alert.alert('Already booked', `"${fRoom}" is already booked for those exact dates.`);
        return;
      }
      const selectedBookable = bookables.find((b) => b.name === fRoom);
      await addBooking({
        title:        fTitle.trim(),
        description:  fDesc.trim(),
        dueDate:      checkOut,
        category:     'general',
        reservedSpot: fRoom,
        site:         selectedBookable?.site ?? fRoom,
        user:         '',
        checkIn,
        checkOut,
        approved:     false,
        type:         fType,
        timeSlot:     fTimeSlot,
      });
      closeModal();
      fetchBookings();
    } catch {
      Alert.alert('Error', 'Failed to add booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (id: string) => {
    Alert.alert('Delete booking', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            setBookings((prev) => prev.filter((x) => x.id !== id));
            await deleteBooking(id);
          } catch {
            Alert.alert('Error', 'Failed to delete booking.');
            fetchBookings();
          }
        },
      },
    ]);
  };

  const handleRoomSelect = async (roomName: string) => {
    setFRoom(roomName);
    setFType('');
    setTypes([]);
    const bookable = bookables.find((b) => b.name === roomName);
    if (!bookable) return;
    setTypesLoading(true);
    try {
      const typeList = await listTypesForBookable(bookable);
      setTypes(typeList);
    } catch {
      setTypes([]);
    } finally {
      setTypesLoading(false);
    }
  };

  const openModal = () => {
    setFTitle(''); setFRoom(''); setFType(''); setFTimeSlot(''); setFDesc('');
    setTypes([]);
    setFCheckIn(new Date().toISOString().slice(0, 10));
    setFCheckOut(new Date().toISOString().slice(0, 10));
    setModalVisible(true);
  };

  const closeModal = () => setModalVisible(false);

  // ── Render ─────────────────────────────────────────────────────────────────

  const renderBooking = ({ item: b }: { item: Booking }) => (
    <View style={styles.card}>
      <View style={styles.cardBody}>
        <View style={styles.cardTopRow}>
          <Text style={styles.cardTitle} numberOfLines={2}>{b.title}</Text>
          <Text style={[styles.statusBadge, b.approved ? styles.statusApproved : styles.statusPending]}>
            {b.approved ? 'Approved' : 'Pending'}
          </Text>
          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={() => handleDelete(b.id)}
            accessibilityRole="button"
            accessibilityLabel={`Delete booking ${b.title}`}
            hitSlop={8}>
            <Ionicons name="trash-outline" size={16} color="#9E3429" />
          </TouchableOpacity>
        </View>
        {!!b.description && (
          <Text style={styles.cardDesc} numberOfLines={1}>{b.description}</Text>
        )}
        <View style={styles.cardMeta}>
          {[...new Set([b.site, b.reservedSpot, b.type, b.timeSlot].filter(Boolean))].map((label) => (
            <Text key={label} style={styles.metaPill}>{label}</Text>
          ))}
        </View>
        <Text style={styles.dueText}>{formatBookingTime(b)}</Text>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Tabs.Screen options={{ headerShown: false }} />
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.pageTitle}>Bookings</Text>
          <Text style={styles.pageSubtitle}>
            {pendingCount} pending | {approvedCount} approved | 0 declined
          </Text>
        </View>
        <TouchableOpacity style={styles.addBtn} accessibilityRole="button" onPress={openModal}>
          <Text style={styles.addBtnText}>New</Text>
        </TouchableOpacity>
      </View>

      {/* Stats */}
      <View style={styles.stats}>
        {[
          { label: 'Pending',  value: pendingCount },
          { label: 'Approved', value: approvedCount },
          { label: 'Declined', value: 0 },
        ].map((s) => (
          <View key={s.label} style={styles.statCard}>
            <Text style={styles.statLabel}>{s.label}</Text>
            <Text style={styles.statValue}>{s.value}</Text>
          </View>
        ))}
      </View>

      {/* Tabs */}
      <View style={styles.tabs}>
        {bookingTabs.map((tab) => (
          <TouchableOpacity
            key={tab}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === tab }}
            style={[styles.tab, activeTab === tab && styles.tabActive]}
            onPress={() => setActiveTab(tab)}>
            <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* List */}
      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={TEAL} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(b) => b.id}
          renderItem={renderBooking}
          contentContainerStyle={styles.list}
          ListEmptyComponent={<Text style={styles.empty}>{activeTab === 'declined' ? 'No declined bookings' : 'No bookings here'}</Text>}
        />
      )}

      {/* Add Modal */}
      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={closeModal}>
        <View style={styles.overlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>New Booking</Text>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalScroll}>

              <Text style={styles.fieldLabel}>Title *</Text>
              <TextInput
                style={styles.input}
                placeholder="Booking title"
                placeholderTextColor="#aaa"
                value={fTitle}
                onChangeText={setFTitle}
              />

              {bookablesError && (
                <Text style={styles.bookablesError}>{bookablesError}</Text>
              )}

              <Text style={styles.fieldLabel}>Room *</Text>
              {bookablesLoading ? (
                <ActivityIndicator style={{ marginVertical: 10 }} color={TEAL} />
              ) : (
                <Dropdown
                  placeholder="Select a room"
                  value={fRoom}
                  options={roomOptions}
                  onSelect={handleRoomSelect}
                />
              )}

              <Text style={styles.fieldLabel}>Type *</Text>
              {typesLoading ? (
                <ActivityIndicator style={{ marginVertical: 10 }} color={TEAL} />
              ) : (
                <Dropdown
                  placeholder={fRoom ? 'Select a type' : 'Select a room first'}
                  value={fType}
                  options={types}
                  onSelect={setFType}
                />
              )}

              <Text style={styles.fieldLabel}>Time Slot *</Text>
              <Dropdown
                placeholder="Select a time slot"
                value={fTimeSlot}
                options={[...TIME_SLOTS]}
                onSelect={setFTimeSlot}
              />

              <Text style={styles.fieldLabel}>Description</Text>
              <TextInput
                style={[styles.input, styles.inputMulti]}
                placeholder="Optional notes"
                placeholderTextColor="#aaa"
                value={fDesc}
                onChangeText={setFDesc}
                multiline
              />

              <Text style={styles.fieldLabel}>Check-in (YYYY-MM-DD) *</Text>
              <TextInput
                style={styles.input}
                placeholder="2025-12-01"
                placeholderTextColor="#aaa"
                value={fCheckIn}
                onChangeText={setFCheckIn}
              />

              <Text style={styles.fieldLabel}>Check-out (YYYY-MM-DD) *</Text>
              <TextInput
                style={styles.input}
                placeholder="2025-12-05"
                placeholderTextColor="#aaa"
                value={fCheckOut}
                onChangeText={setFCheckOut}
              />

              <View style={styles.modalFooter}>
                <TouchableOpacity style={styles.cancelBtn} onPress={closeModal} disabled={submitting}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.saveBtn, submitting && styles.saveBtnDisabled]}
                  onPress={handleAdd}
                  disabled={submitting}>
                  <Text style={styles.saveBtnText}>{submitting ? 'Checking…' : 'Save Booking'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 18, paddingBottom: 20 },
  pageTitle: { fontSize: 26, fontWeight: '900', color: DARK_TEAL },
  pageSubtitle: { fontSize: 13, color: DARK_TEAL, marginTop: 2 },
  addBtn: { backgroundColor: DARK_TEAL, paddingHorizontal: 19, paddingVertical: 9, borderRadius: 999 },
  addBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },

  stats: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, marginBottom: 24 },
  statCard: { flex: 1, backgroundColor: YELLOW, borderWidth: 1.5, borderColor: TEAL, borderRadius: 13, paddingHorizontal: 9, paddingVertical: 8 },
  statLabel: { fontSize: 11, color: DARK_TEAL, fontWeight: '800', textTransform: 'uppercase' },
  statValue: { fontSize: 26, fontWeight: '900', color: DARK_TEAL },

  tabs: { flexDirection: 'row', marginHorizontal: 16, backgroundColor: SAGE, borderRadius: 999, padding: 4, marginBottom: 16 },
  tab: { flex: 1, minHeight: 33, justifyContent: 'center', paddingHorizontal: 2, borderRadius: 999, alignItems: 'center' },
  tabActive: { backgroundColor: DARK_TEAL },
  tabText: { fontSize: 12, color: '#123E35', fontWeight: '700', textAlign: 'center' },
  tabTextActive: { color: '#fff' },

  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 11 },
  empty: { textAlign: 'center', color: DARK_TEAL, fontSize: 14, marginTop: 32, fontWeight: '600' },
  card: { borderRadius: 13, borderWidth: 1.5, borderColor: TEAL, paddingHorizontal: 12, paddingVertical: 9 },
  cardBody: { gap: 5 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  cardTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: DARK_TEAL },
  statusBadge: { minWidth: 65, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, fontSize: 10, fontWeight: '800', overflow: 'hidden', textAlign: 'center' },
  statusApproved: { backgroundColor: DARK_TEAL, color: '#fff' },
  statusPending: { backgroundColor: '#F9E84E', color: '#16493E' },
  cardDesc: { fontSize: 12, color: '#316C60' },
  cardMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  metaPill: { backgroundColor: SAGE, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3, fontSize: 10, color: '#123E35', fontWeight: '700', overflow: 'hidden' },
  dueText: { fontSize: 12, color: '#316C60', fontWeight: '700' },
  deleteBtn: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },

  // modal
  overlay:    { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  modal:      { backgroundColor: BG, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, maxHeight: '92%' },
  modalTitle: { fontSize: 20, fontWeight: '900', color: DARK_TEAL, marginBottom: 16 },
  modalScroll: { paddingBottom: 8 },

  fieldLabel: { fontSize: 12, color: TEAL, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6, marginTop: 14 },
  input:      { borderWidth: 1.5, borderColor: BORDER, borderRadius: 14, padding: 12, fontSize: 14, color: DARK_TEAL, backgroundColor: '#FFFDF0', fontWeight: '600' },
  inputMulti: { minHeight: 72, textAlignVertical: 'top' },

  dropdownTrigger:          { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
                              borderWidth: 1.5, borderColor: BORDER, borderRadius: 14, padding: 12, backgroundColor: '#fafafa' },
  dropdownValue:            { fontSize: 14, color: DARK_TEAL, fontWeight: '600' },
  dropdownPlaceholder:      { fontSize: 14, color: '#aaa' },
  dropdownList:             { borderWidth: 1.5, borderColor: BORDER, borderRadius: 14, backgroundColor: '#fff', marginTop: 4, overflow: 'hidden' },
  dropdownOption:           { paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: BORDER },
  dropdownOptionActive:     { backgroundColor: YELLOW },
  dropdownOptionText:       { fontSize: 14, color: DARK_TEAL },
  dropdownOptionTextActive: { fontWeight: '800', color: DARK_TEAL },
  dropdownEmpty:            { paddingHorizontal: 14, paddingVertical: 12, fontSize: 13, color: '#aaa' },

  modalFooter:     { flexDirection: 'row', gap: 10, marginTop: 20 },
  cancelBtn:       { flex: 1, padding: 14, borderWidth: 1.5, borderColor: BORDER, borderRadius: 999, alignItems: 'center' },
  cancelBtnText:   { fontSize: 14, color: TEAL, fontWeight: '700' },
  saveBtn:         { flex: 2, padding: 14, backgroundColor: TEAL, borderRadius: 999, alignItems: 'center',
                     shadowColor: TEAL, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.3, shadowRadius: 6, elevation: 4 },
  saveBtnText:     { fontSize: 14, color: '#fff', fontWeight: '800' },
  saveBtnDisabled: { opacity: 0.6 },
  bookablesError:  { fontSize: 12, color: '#b91c1c', backgroundColor: '#fef2f2', borderRadius: 10, padding: 10, marginTop: 8 },
});
