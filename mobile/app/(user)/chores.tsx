import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { markChoreCompleted } from '@/services/choreService';
import { useAuth } from '@/state/auth';

const TEAL = '#007D70';
const DARK_TEAL = '#00564B';
const CREAM = '#F7F5D0';
const YELLOW = '#FFF8B5';

export default function Chores() {
  const { user } = useAuth();
  const [submitting, setSubmitting] = useState(false);

  const handleMarkComplete = async () => {
    if (!user?.uid) {
      Alert.alert('Sign in required', 'Log in to record chore completion.');
      return;
    }
    try {
      setSubmitting(true);
      await markChoreCompleted(user.uid);
      Alert.alert('Saved', 'Chore completion was recorded for this week.');
    } catch {
      Alert.alert('Error', 'Unable to mark chore as completed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Tabs.Screen options={{ headerShown: false }} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">Chores</Text>
        <Text style={styles.subtitle}>
          Mark your weekly chore as done when finished. Staff manage the rotating schedule.
        </Text>

        <View style={styles.panel}>
          <Text style={styles.panelTitle} accessibilityRole="header">My Chores</Text>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Mark this week complete</Text>
            <Text style={styles.cardBodyText}>This records completion for your account for the current week.</Text>
            <Pressable
              style={[styles.primaryButton, (submitting || !user) && styles.primaryButtonDisabled]}
              accessibilityRole="button"
              accessibilityState={{ busy: submitting, disabled: submitting || !user }}
              onPress={handleMarkComplete}
              disabled={submitting || !user}>
              <Text style={styles.primaryButtonText}>
                {submitting ? 'Saving…' : 'Mark my week complete'}
              </Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CREAM },
  content: { paddingHorizontal: 16, paddingTop: 18, paddingBottom: 24, gap: 12 },
  title: { fontSize: 26, fontWeight: '900', color: DARK_TEAL },
  subtitle: { color: DARK_TEAL, lineHeight: 20, fontSize: 14 },
  panel: { backgroundColor: TEAL, borderRadius: 16, padding: 11, gap: 9, marginTop: 4 },
  panelTitle: { fontSize: 16, fontWeight: '800', color: '#fff' },
  card: {
    backgroundColor: YELLOW,
    borderRadius: 13,
    padding: 14,
    gap: 8,
  },
  cardTitle: { fontSize: 17, fontWeight: '800', color: DARK_TEAL },
  cardBodyText: { color: TEAL, fontSize: 14, lineHeight: 20 },
  primaryButton: {
    backgroundColor: DARK_TEAL,
    borderRadius: 999,
    alignItems: 'center',
    paddingVertical: 12,
    marginTop: 4,
  },
  primaryButtonDisabled: { opacity: 0.5 },
  primaryButtonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});
