import { router } from 'expo-router';

/** Opens the Others tab from any screen that still exposes the menu action. */
export function useOpenDrawer(): () => void {
  return () => router.navigate('/(main)/(stack)');
}
