import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, Tabs } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Timestamp } from 'firebase/firestore';
import { logoutResident } from '@/services/authService';
import { listAnnouncements } from '@/services/announcementService';
import { listChoresForUser } from '@/services/choreService';
import { listUsersBookings } from '@/services/roomBookingService';
import { useAuth } from '@/state/auth';

const TEAL = '#007D70';
const DARK_TEAL = '#00564B';
const CREAM = '#F7F5D0';

type Announcement = {
  id: string;
  title: string;
  description?: string;
  category?: string;
  dueDate?: { seconds?: number } | Date;
};

type Booking = {
  id: string;
  title: string;
  site?: string;
  reservedSpot?: string;
  type?: string;
  checkIn?: { seconds?: number } | Date;
  checkOut?: { seconds?: number } | Date;
  approved?: boolean;
};

type ChoreRow = {
  id: string;
  title: string;
  description?: string;
  site?: string;
  dueDate?: { seconds?: number } | Date;
  isCompleted?: boolean;
};

const toDate = (value?: { seconds?: number } | Date | Timestamp): Date => {
  if (!value) return new Date(0);
  if (value instanceof Date) return value;
  if (value instanceof Timestamp) return value.toDate();
  if (typeof value === 'object' && 'seconds' in value && typeof value.seconds === 'number') {
    return new Date(value.seconds * 1000);
  }
  return new Date(0);
};

function SectionBox({
  title,
  children,
  empty,
  maxHeight,
  titleIcon,
  onOpen,
  footer,
}: {
  title: string;
  children?: React.ReactNode;
  empty?: string;
  maxHeight: number;
  titleIcon?: keyof typeof Ionicons.glyphMap;
  onOpen?: () => void;
  footer?: React.ReactNode;
}) {
  const heading = (
    <>
      {titleIcon && <Ionicons name={titleIcon} size={19} color="#fff" />}
      <Text style={styles.sectionBoxTitle}>{title}</Text>
    </>
  );
  return (
    <View style={styles.sectionBox}>
      {onOpen ? (
        <Pressable style={styles.sectionHeading} accessibilityRole="button"
          accessibilityLabel={`Open ${title}`} onPress={onOpen} hitSlop={6}>
          {heading}
          <Ionicons name="arrow-forward" size={19} color="#fff" />
        </Pressable>
      ) : (
        <View style={styles.sectionHeading}>{heading}</View>
      )}
      {empty ? (
        <Text style={styles.emptySection}>{empty}</Text>
      ) : (
        <ScrollView
          style={{ maxHeight }}
          contentContainerStyle={styles.sectionItems}
          nestedScrollEnabled>
          {children}
        </ScrollView>
      )}
      {footer}
    </View>
  );
}

function ItemCard({ children }: { children: React.ReactNode }) {
  return <View style={styles.itemCard}>{children}</View>;
}

function AnnouncementCard({ announcement }: { announcement: Announcement }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Pressable
      style={styles.announcement}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      onPress={() => setExpanded((value) => !value)}>
      <Text style={styles.announcementTitle} numberOfLines={expanded ? undefined : 1}>
        {announcement.title}
      </Text>
      <View style={styles.announcementBody}>
        {!!announcement.description && (
          <Text style={styles.announcementDescription} numberOfLines={expanded ? undefined : 2}>
            {announcement.description}
          </Text>
        )}
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={17} color={DARK_TEAL} style={styles.announcementChevron} />
      </View>
      {expanded && (announcement.category || announcement.dueDate) && (
        <Text style={styles.cardMeta}>
          {[announcement.category, announcement.dueDate && `Due ${dayLabel(toDate(announcement.dueDate))}`].filter(Boolean).join(' | ')}
        </Text>
      )}
    </Pressable>
  );
}

function dayLabel(date: Date) {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === tomorrow.toDateString()) return 'Tomorrow';
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function bookingTime(booking: Booking) {
  const start = toDate(booking.checkIn);
  const time = (date: Date) => date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const end = booking.checkOut ? toDate(booking.checkOut) : null;
  const endLabel = end && end > start
    ? `–${end.toDateString() === start.toDateString() ? '' : `${dayLabel(end)} `}${time(end)}`
    : '';
  return `${dayLabel(start)} ${time(start)}${endLabel}`;
}

export default function UserDashboard() {
  const { user, profile } = useAuth();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [chores, setChores] = useState<ChoreRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchHomeData = useCallback(async () => {
    if (!user?.uid) return;
    const [announcementResult, bookingResult, choreResult] = await Promise.allSettled([
      listAnnouncements(),
      listUsersBookings(),
      listChoresForUser(user.uid),
    ]);
    if (announcementResult.status === 'fulfilled') setAnnouncements(announcementResult.value as Announcement[]);
    if (bookingResult.status === 'fulfilled') setBookings(bookingResult.value as Booking[]);
    if (choreResult.status === 'fulfilled') setChores(choreResult.value as ChoreRow[]);
  }, [user?.uid]);

  useEffect(() => {
    if (!user?.uid) { setLoading(false); return; }
    (async () => {
      try { setLoading(true); await fetchHomeData(); }
      finally { setLoading(false); }
    })();
  }, [fetchHomeData, user?.uid]);

  const upcomingBookings = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return bookings
      .filter((b) => toDate(b.checkIn) >= startOfToday)
      .sort((a, b) => toDate(a.checkIn).getTime() - toDate(b.checkIn).getTime());
  }, [bookings]);

  const handleRefresh = async () => {
    if (!user?.uid) return;
    try { setRefreshing(true); await fetchHomeData(); }
    finally { setRefreshing(false); }
  };

  const handleLogout = async () => {
    setAnnouncements([]);
    setBookings([]);
    setChores([]);
    await logoutResident();
    router.replace('/');
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.center]}>
        <ActivityIndicator color={TEAL} size="large" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <Tabs.Screen options={{ headerShown: false }} />
      <ScrollView
        style={styles.outerScroll}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={TEAL} />}
        showsVerticalScrollIndicator={false}>

        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.welcomeText}>
            Welcome, <Text style={styles.welcomeBold}>{profile?.name ?? 'User'}!</Text>
          </Text>
          <Pressable style={styles.logoutBtn} onPress={handleLogout}>
            <Text style={styles.logoutText}>Log Out</Text>
          </Pressable>
        </View>


        <ScrollView
          style={styles.announcementList}
          contentContainerStyle={styles.announcementItems}
          nestedScrollEnabled
          accessibilityLabel="Announcements">
          {announcements.length ? announcements.map((announcement) => (
            <AnnouncementCard key={announcement.id} announcement={announcement} />
          )) : <Text style={styles.cardMeta}>No announcements yet.</Text>}
        </ScrollView>

        <SectionBox
          title="My Chores"
          titleIcon="checkmark-circle"
          onOpen={() => router.navigate('/(user)/chores')}
          maxHeight={260}
          empty={chores.length ? undefined : 'No chores assigned.'}>
          {chores.map((chore) => {
            const due = chore.dueDate ? toDate(chore.dueDate) : null;
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            const overdue = due && due < today && !chore.isCompleted;
            return (
              <ItemCard key={chore.id}>
                <View style={styles.cardHeading}>
                  <Text style={styles.cardTitle} numberOfLines={1}>{chore.title}</Text>
                  {overdue ? <Text style={styles.overdue}>Overdue</Text> : null}
                  {chore.isCompleted ? <Text style={styles.cardMeta}>Done</Text> : null}
                </View>
                {!!chore.description && <Text style={styles.cardDesc} numberOfLines={2}>{chore.description}</Text>}
                <Text style={styles.cardMeta}>
                  {[chore.site, due && `Due ${dayLabel(due)}`].filter(Boolean).join(' | ')}
                </Text>
              </ItemCard>
            );
          })}
        </SectionBox>

        <SectionBox
          title="Upcoming Bookings"
          titleIcon="calendar"
          maxHeight={132}
          empty={upcomingBookings.length ? undefined : 'No upcoming bookings.'}
          footer={
            <Pressable style={styles.manageBookingBtn} accessibilityRole="button"
              onPress={() => router.navigate('/(user)/bookings')}>
              <Text style={styles.manageBookingText}>Manage booking</Text>
            </Pressable>
          }>
          {upcomingBookings.map((booking) => (
            <ItemCard key={booking.id}>
              <View style={styles.cardHeading}>
                <Text style={styles.cardTitle} numberOfLines={1}>{booking.reservedSpot || booking.title}</Text>
                {booking.approved === false && <Text style={styles.cardMeta}>Pending</Text>}
              </View>
              <Text style={styles.cardMeta}>
                {[booking.type?.toUpperCase(), bookingTime(booking)].filter(Boolean).join(' | ')}
              </Text>
            </ItemCard>
          ))}
        </SectionBox>

        <Pressable style={styles.feedbackBtn} accessibilityRole="button" onPress={() => router.navigate('/(user)/feedback')}>
          <Text style={styles.feedbackText}>Make Feedback</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: CREAM },
  center: { justifyContent: 'center', alignItems: 'center' },
  outerScroll: { flex: 1 },
  content: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 16, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  welcomeText: { flex: 1, fontSize: 24, color: DARK_TEAL },
  welcomeBold: { fontWeight: '800' },
  logoutBtn: { backgroundColor: DARK_TEAL, paddingVertical: 8, paddingHorizontal: 13, borderRadius: 999 },
  logoutText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  announcementList: { maxHeight: 216 },
  announcementItems: { gap: 10, paddingBottom: 1 },
  announcement: {
    backgroundColor: '#FFF8B5', borderColor: TEAL, borderWidth: 1, borderLeftWidth: 4,
    borderRadius: 5, paddingHorizontal: 12, paddingVertical: 9, gap: 5,
  },
  announcementTitle: { color: DARK_TEAL, fontWeight: '700', fontSize: 16 },
  announcementBody: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  announcementDescription: { flex: 1, color: DARK_TEAL, fontSize: 13 },
  announcementChevron: { marginLeft: 'auto' },
  sectionBox: { backgroundColor: TEAL, borderRadius: 16, padding: 11, gap: 9 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  sectionBoxTitle: { flex: 1, color: '#fff', fontSize: 16, fontWeight: '800' },
  sectionItems: { gap: 7, paddingBottom: 1 },
  manageBookingBtn: { minHeight: 40, borderRadius: 999, padding: 8, justifyContent: 'center', alignItems: 'center', backgroundColor: CREAM },
  manageBookingText: { color: DARK_TEAL, fontSize: 13, fontWeight: '800' },
  emptySection: { color: '#fff', fontSize: 13, paddingBottom: 4 },
  itemCard: { backgroundColor: CREAM, borderRadius: 13, paddingHorizontal: 14, paddingVertical: 8, gap: 2 },
  cardHeading: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  cardTitle: { flexShrink: 1, color: DARK_TEAL, fontSize: 15, fontWeight: '800' },
  cardDesc: { color: DARK_TEAL, fontSize: 12 },
  cardMeta: { color: '#316C60', fontSize: 11, fontWeight: '600' },
  overdue: { color: '#9E3429', fontWeight: '700', fontSize: 11 },
  feedbackBtn: { marginHorizontal: 10, borderRadius: 999, padding: 12, alignItems: 'center', backgroundColor: TEAL },
  feedbackText: { color: '#fff', fontWeight: '800', fontSize: 17 },
});
