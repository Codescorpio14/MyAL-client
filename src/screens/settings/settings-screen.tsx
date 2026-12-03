import { router } from 'expo-router';
import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppBar } from '@/components/shell/app-bar';
import { useOpenDrawer } from '@/components/shell/use-open-drawer';
import { AppIcon } from '@/components/ui/app-icons';
import { AppText } from '@/components/ui/app-text';
import { Ripple } from '@/components/ui/ripple';
import { useSettings } from '@/store/settings';
import { ACCENT_BY_KEY } from '@/theme/tokens';
import { useTheme } from '@/theme/theme-context';

const SECTIONS = [
  { key: 'general', title: 'General', subtitle: 'Lists, refresh, and local cache', icon: 'settings' },
  { key: 'calendar', title: 'Calendar', subtitle: 'Schedule filters and week layout', icon: 'calendar' },
  { key: 'appearance', title: 'Appearance', subtitle: 'Theme, colors, and card layout', icon: 'circles' },
  { key: 'notifications', title: 'Notifications', subtitle: 'MAL notification support', icon: 'notification' },
  { key: 'friends', title: 'Friends', subtitle: 'Friend activity availability', icon: 'club' },
  { key: 'account', title: 'Account', subtitle: 'MyAnimeList connection', icon: 'account' },
  { key: 'about', title: 'About', subtitle: 'App details, privacy, and project links', icon: 'info' },
] as const;

export function SettingsScreen() {
  const theme = useTheme();
  const settings = useSettings();
  const insets = useSafeAreaInsets();
  const openDrawer = useOpenDrawer();

  return (
    <View style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}>
      <AppBar title="Settings & more" onMenuPress={openDrawer} />
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: 20 + insets.bottom },
        ]}
      >
        <View style={[styles.hero, { backgroundColor: theme.brush.hamburgerInnerBackground }]}>
          <View style={[styles.heroIcon, { backgroundColor: theme.accentOpaque }]}>
            <AppIcon name="settings" size={25} color={theme.accentColor} />
          </View>
          <View style={styles.heroCopy}>
            <AppText size={theme.fontSize.big} weight="medium" color={theme.brush.text}>
              Make MyAL yours
            </AppText>
            <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
              Adjust how your lists, schedule, and app look and behave.
            </AppText>
          </View>
          <View style={[styles.themeBadge, { borderColor: theme.brush.detailsGeneralBorder }]}>
            <AppText size={theme.fontSize.small} color={theme.brush.text}>
              {settings.themeMode === 'dark' ? 'Dark' : 'Light'}
            </AppText>
            <View style={[styles.accentDot, { backgroundColor: ACCENT_BY_KEY[settings.accent].base }]} />
          </View>
        </View>

        <AppText
          size={theme.fontSize.small}
          weight="medium"
          color={theme.brush.settingsSubtitle}
          style={styles.sectionLabel}
        >
          PREFERENCES
        </AppText>

        {SECTIONS.map((section) => (
          <Ripple
            key={section.key}
            accessibilityRole="button"
            onPress={() => router.push(`/settings-section?section=${section.key}`)}
            style={[
              styles.folder,
              { backgroundColor: theme.brush.hamburgerInnerBackground },
            ]}
          >
            <View style={[styles.sectionIcon, { backgroundColor: theme.brush.deepBackground }]}>
              <AppIcon name={section.icon} size={22} color={theme.accentColor} />
            </View>
            <View style={styles.folderCopy}>
              <AppText size={theme.fontSize.medium} weight="medium" color={theme.brush.text}>
                {section.title}
              </AppText>
              <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
                {section.subtitle}
              </AppText>
            </View>
            <AppIcon name="go" size={20} color={theme.brush.settingsSubtitle} />
          </Ripple>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 14, paddingTop: 12, gap: 9 },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    marginBottom: 7,
    borderRadius: 16,
    gap: 12,
  },
  heroIcon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
  },
  heroCopy: { flex: 1, gap: 5 },
  themeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 20,
    gap: 7,
  },
  accentDot: { width: 9, height: 9, borderRadius: 5 },
  sectionLabel: { marginTop: 4, marginLeft: 3, letterSpacing: 1 },
  folder: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 14,
    gap: 12,
  },
  sectionIcon: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 13,
  },
  folderCopy: { flex: 1, gap: 4 },
});
