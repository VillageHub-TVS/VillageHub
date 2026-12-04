import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const resources = [
  { label: 'Food Bank', category: 'food-bank' },
  { label: 'Free Food Stand', category: 'food-stand' },
  { label: 'Mobile Clinic', category: 'mobile-clinic' },
];

export default function PublicResources() {
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>Public Resources</Text>
        {resources.map(({ label, category }) => (
          <Pressable
            key={label}
            accessibilityRole="link"
            accessibilityHint="Opens the resource calendar"
            onPress={() => router.push({ pathname: '/(user)/publicResources/[category]', params: { category } })}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
            <Text style={styles.label}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F7F5D0' },
  content: { paddingHorizontal: 16, paddingTop: 24, paddingBottom: 24, gap: 18 },
  title: { color: '#00564B', fontSize: 26, fontWeight: '900', marginHorizontal: 12, marginBottom: 32 },
  card: {
    minHeight: 55,
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#007D70',
    backgroundColor: '#80B99F',
    shadowColor: '#294E40',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 2,
    elevation: 2,
  },
  pressed: { backgroundColor: '#A9C8A0' },
  label: { color: '#003E35', fontSize: 20, fontWeight: '900' },
});
