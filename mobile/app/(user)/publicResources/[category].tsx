import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const cream = '#F7F5D0';
const teal = '#007D70';
const ink = '#00564B';
const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

type Resource = {
  name: string;
  address: string;
  distance: string;
  days: number[];
  hours: string;
  details: string;
};

const calendars: Record<string, { title: string; resources: Resource[] }> = {
  'food-bank': {
    title: 'Food Banks',
    resources: [
      { name: 'Richmond Community Pantry', address: '101 Example Avenue, Richmond, CA', distance: '1.2 mi',
        days: [1, 2, 4], hours: '9:00 AM – 5:00 PM', details: 'Sample service: groceries and shelf-stable pantry boxes.' },
      { name: 'Bayview Food Bank', address: '220 Sample Street, Richmond, CA', distance: '2.5 mi',
        days: [2, 3, 6], hours: '10:00 AM – 2:00 PM', details: 'Sample service: fresh produce and family grocery bags.' },
      { name: 'Harbor Food Pantry', address: '45 Demo Lane, Richmond, CA', distance: '3.1 mi',
        days: [0, 2, 5], hours: '12:00 PM – 4:00 PM', details: 'Sample service: walk-up pantry pickup.' },
    ],
  },
  'food-stand': {
    title: 'Free Food Stands',
    resources: [
      { name: 'Maple Street Free Fridge', address: '18 Example Avenue, Richmond, CA', distance: '0.8 mi',
        days: [0, 1, 2, 3, 4, 5, 6], hours: '8:00 AM – 7:00 PM', details: 'Sample service: self-serve produce and prepared meals.' },
      { name: 'Cedar Corner Produce Stand', address: '72 Sample Street, Richmond, CA', distance: '2.0 mi',
        days: [2, 4, 6], hours: '11:00 AM – 3:00 PM', details: 'Sample service: seasonal fruit and vegetables.' },
    ],
  },
  'mobile-clinic': {
    title: 'Mobile Clinics',
    resources: [
      { name: 'Alameda Health System', address: '310 Example Avenue, Oakland, CA', distance: '2.8 mi',
        days: [1, 2, 4], hours: '9:00 AM – 1:00 PM', details: 'Sample service: walk-up wellness visits.' },
      { name: "Mrs Dalloway's", address: '84 Sample Street, Berkeley, CA', distance: '4.1 mi',
        days: [2, 3, 6], hours: '1:00 PM – 4:00 PM', details: 'Sample service: mobile health information and referrals.' },
    ],
  },
};

const formatDate = (date: Date, options: Intl.DateTimeFormatOptions) => date.toLocaleDateString('en-US', options);

function ResourceCard({ resource, weekday }: { resource: Resource; weekday: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={styles.card}>
      <View style={styles.cardHeading}>
        <Text style={styles.cardTitle}>{resource.name}</Text>
        <Text style={styles.distance}>{resource.distance}</Text>
      </View>
      <View style={styles.address}>
        <Ionicons name="location-outline" size={14} color={ink} />
        <Text style={styles.addressText}>{resource.address}</Text>
      </View>
      <Text style={styles.hoursLabel}>Hours of Operation</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={weekday + ' hours: ' + resource.hours}
        style={styles.hours}
        onPress={() => setExpanded((open) => !open)}>
        <Text style={styles.hoursText}>{weekday.toUpperCase()}: {resource.hours}</Text>
        <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={ink} />
      </Pressable>
      {expanded && (
        <View style={styles.details}>
          <Text style={styles.addressText}>Open {resource.days.map((day) => weekdayNames[day]).join(', ')}</Text>
          <Text style={styles.addressText}>{resource.details}</Text>
        </View>
      )}
    </View>
  );
}

export default function ResourceCalendar() {
  const { category } = useLocalSearchParams<{ category: string }>();
  const calendar = calendars[category];
  const [date, setDate] = useState(() => new Date());
  const year = date.getFullYear();
  const month = date.getMonth();
  const first = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0).getDate();
  const weekCount = Math.ceil((first.getDay() + lastDay) / 7);
  const available = calendar?.resources.filter((resource) => resource.days.includes(date.getDay())) ?? [];
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(user)/publicResources/index');
  };

  if (!calendar || !Object.hasOwn(calendars, category)) {
    return (
      <SafeAreaView style={styles.screen} edges={['top']}>
        <Pressable style={styles.back} accessibilityRole="button" onPress={goBack}>
          <Text style={styles.backText}>Back to Public Resources</Text>
        </Pressable>
        <Text style={styles.title}>Resource calendar unavailable</Text>
      </SafeAreaView>
    );
  }

  const move = (offset: number) => {
    const end = new Date(year, month + offset + 1, 0).getDate();
    setDate(new Date(year, month + offset, Math.min(date.getDate(), end)));
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable accessibilityRole="button" onPress={goBack} style={styles.back}>
          <Ionicons name="chevron-back" size={17} color={ink} />
          <Text style={styles.backText}>Public Resources</Text>
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>{calendar.title}</Text>
        <Text style={styles.sample}>Sample listings. Locations, distances, and hours are for the demo.</Text>

        <View style={styles.calendar}>
          <View style={styles.calendarHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous month" style={styles.arrow} onPress={() => move(-1)}>
              <Ionicons name="chevron-back" size={17} color={ink} />
            </Pressable>
            <Text style={styles.month}>{formatDate(first, { month: 'long', year: 'numeric' })}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Next month" style={styles.arrow} onPress={() => move(1)}>
              <Ionicons name="chevron-forward" size={17} color={ink} />
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.today} onPress={() => setDate(new Date())}>
              <Text style={styles.todayText}>Today</Text>
            </Pressable>
          </View>
          <View style={styles.week}>
            {weekdayNames.map((name) => <Text key={name} style={styles.weekday}>{name.toUpperCase()}</Text>)}
          </View>
          {Array.from({ length: weekCount }, (_, week) => (
            <View key={week} style={styles.week}>
              {weekdayNames.map((_, column) => {
                const day = new Date(year, month, week * 7 + column - first.getDay() + 1);
                const selected = day.getMonth() === month && day.getDate() === date.getDate();
                return (
                  <Pressable key={column} accessibilityRole="button" accessibilityState={{ selected }}
                    accessibilityLabel={formatDate(day, { dateStyle: 'full' })}
                    onPress={() => setDate(day)} style={styles.day}>
                    <View style={[styles.dayCircle, selected && styles.selectedDay]}>
                      <Text style={[styles.dayText, day.getMonth() !== month && styles.adjacentDay]}>{day.getDate()}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        <View style={styles.schedule}>
          <Text style={styles.scheduleWeekday}>{formatDate(date, { weekday: 'long' })}</Text>
          <Text accessibilityRole="header" style={styles.scheduleTitle}>{formatDate(date, { month: 'long', day: 'numeric' })}</Text>
          <View style={styles.cards}>
            {available.map((resource) => (
              <ResourceCard key={date.toDateString() + resource.name} resource={resource} weekday={weekdayNames[date.getDay()]} />
            ))}
            {available.length === 0 && <Text style={styles.empty}>No sample resources open on this day.</Text>}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: cream },
  content: { padding: 16, gap: 12, width: '100%', maxWidth: 560, alignSelf: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, alignSelf: 'flex-start' },
  backText: { color: ink, fontSize: 13, fontWeight: '700' },
  title: { color: ink, fontSize: 26, fontWeight: '900' },
  sample: { color: '#546C5F', fontSize: 12, lineHeight: 17 },
  calendar: { borderColor: teal, borderWidth: 1, borderRadius: 9, paddingBottom: 6 },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingRight: 8, borderBottomWidth: 1, borderBottomColor: teal },
  arrow: { minHeight: 42, minWidth: 34, alignItems: 'center', justifyContent: 'center' },
  month: { flex: 1, color: ink, fontSize: 16, fontWeight: '800' },
  today: { borderRadius: 999, borderColor: '#80B99F', borderWidth: 1, paddingHorizontal: 11, paddingVertical: 6 },
  todayText: { color: ink, fontSize: 12, fontWeight: '700' },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', color: ink, fontSize: 10, fontWeight: '800', paddingVertical: 8 },
  day: { flex: 1, minHeight: 35, justifyContent: 'center', alignItems: 'center' },
  dayCircle: { width: 29, height: 29, justifyContent: 'center', alignItems: 'center' },
  selectedDay: { borderRadius: 15, borderColor: teal, borderWidth: 1, backgroundColor: '#E8EBC5' },
  dayText: { color: ink, fontWeight: '700', fontSize: 12 },
  adjacentDay: { color: '#647B6B' },
  schedule: { backgroundColor: '#2C8976', borderRadius: 11, padding: 12 },
  scheduleWeekday: { color: '#F2F4DE', fontSize: 12, fontWeight: '600' },
  scheduleTitle: { color: cream, fontSize: 23, fontWeight: '800' },
  cards: { marginTop: 13, gap: 9 },
  card: { backgroundColor: cream, borderRadius: 9, borderWidth: 1, borderColor: ink, borderLeftWidth: 6, padding: 10, gap: 4 },
  cardHeading: { flexDirection: 'row', gap: 8, alignItems: 'baseline', justifyContent: 'space-between' },
  cardTitle: { flexShrink: 1, color: ink, fontSize: 17, fontWeight: '800' },
  distance: { color: '#316C60', fontSize: 12, fontWeight: '700' },
  address: { flexDirection: 'row', alignItems: 'flex-start', gap: 4 },
  addressText: { flexShrink: 1, color: '#316C60', fontSize: 12, lineHeight: 17 },
  hoursLabel: { marginTop: 4, color: ink, fontSize: 12, fontWeight: '800' },
  hours: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  hoursText: { color: '#316C60', fontSize: 12, fontWeight: '700' },
  details: { borderTopWidth: 1, borderTopColor: '#A9C8A0', paddingTop: 6, gap: 3 },
  empty: { color: cream, paddingVertical: 10 },
});
