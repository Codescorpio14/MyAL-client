import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Switch, View } from 'react-native';

import packageJson from '../../../package.json';
import { checkForAppUpdate, useAppUpdate } from '@/api/app-updates';
import { useAuth } from '@/api/auth';
import { clearCache } from '@/api/cache';
import { AppBar } from '@/components/shell/app-bar';
import { AppIcon, IconName } from '@/components/ui/app-icons';
import { AppText } from '@/components/ui/app-text';
import { Ripple } from '@/components/ui/ripple';
import { setSetting, updateSettings, useSettings } from '@/store/settings';
import { ACCENTS } from '@/theme/tokens';
import { useTheme } from '@/theme/theme-context';

const SECTION_KEYS = [
  'appearance',
  'general',
  'calendar',
  'notifications',
  'friends',
  'account',
  'about',
] as const;
type ToggleSetting =
  | 'listSortAscending'
  | 'pullToRefreshEnabled'
  | 'preferEnglishTitles'
  | 'cacheEnabled'
  | 'autoCheckForUpdates'
  | 'hideMangaSection'
  | 'roundedAnimeCards'
  | 'cardShowProgressDetails'
  | 'cardShowEpisodeCount'
  | 'cardShowAiringInfo'
  | 'calendarIncludeWatching'
  | 'calendarIncludePlanned'
  | 'calendarIncludeAllAiring'
  | 'calendarMondayFirst'
  | 'calendarStartOnToday'
  | 'calendarRemoveEmptyDays';

function ToggleRow({
  title,
  description,
  value,
  onValueChange,
}: {
  title: string;
  description: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.toggleRow, { borderBottomColor: theme.brush.detailsGeneralBorder }]}>
      <View style={styles.toggleCopy}>
        <AppText size={theme.fontSize.normal} color={theme.brush.text}>
          {title}
        </AppText>
        <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
          {description}
        </AppText>
      </View>
      <Switch
        accessibilityLabel={title}
        value={value}
        onValueChange={onValueChange}
        thumbColor={value ? theme.accentColor : undefined}
        trackColor={{
          true: theme.accentLight,
          false: theme.brush.detailsGeneralBorder,
        }}
      />
    </View>
  );
}

function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Ripple
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.choice,
        {
          backgroundColor: selected ? theme.accentDark : theme.brush.animeItemBackground,
          borderColor: selected ? theme.accentColor : theme.brush.detailsGeneralBorder,
        },
      ]}
    >
      <AppText size={theme.fontSize.normal} color={selected ? '#fff' : theme.brush.text}>
        {label}
      </AppText>
      {selected ? <AppIcon name="ok" size={17} color="#fff" /> : null}
    </Ripple>
  );
}

function Group({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.group, { backgroundColor: theme.brush.hamburgerInnerBackground }]}>
      <AppText size={theme.fontSize.medium} color={theme.accentColor} style={styles.groupTitle}>
        {title}
      </AppText>
      {description ? (
        <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle} style={styles.groupDescription}>
          {description}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}

function InfoPanel({
  icon,
  title,
  description,
}: {
  icon: IconName;
  title: string;
  description: string;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.infoPanel, { backgroundColor: theme.brush.animeItemBackground }]}>
      <View style={[styles.infoIcon, { backgroundColor: theme.accentOpaque }]}>
        <AppIcon name={icon} size={21} color={theme.accentColor} />
      </View>
      <View style={styles.infoCopy}>
        <AppText size={theme.fontSize.normal} weight="medium" color={theme.brush.text}>
          {title}
        </AppText>
        <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
          {description}
        </AppText>
      </View>
    </View>
  );
}

function ExternalLink({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Ripple
      accessibilityRole="link"
      onPress={onPress}
      style={[styles.externalLink, { borderBottomColor: theme.brush.detailsGeneralBorder }]}
    >
      <AppIcon name={icon} size={21} color={theme.accentColor} />
      <View style={styles.externalCopy}>
        <AppText size={theme.fontSize.normal} color={theme.brush.text}>
          {title}
        </AppText>
        <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
          {subtitle}
        </AppText>
      </View>
      <AppIcon name="go" size={18} color={theme.brush.settingsSubtitle} />
    </Ripple>
  );
}

export function SettingsSectionScreen() {
  const theme = useTheme();
  const auth = useAuth();
  const settings = useSettings();
  const appUpdate = useAppUpdate();
  const params = useLocalSearchParams<{ section?: string }>();
  const requestedSection =
    typeof params.section === 'string' ? params.section.toLowerCase() : '';
  const section = SECTION_KEYS.find((key) => key === requestedSection) ?? 'general';
  const title = {
    appearance: 'Appearance',
    general: 'General',
    calendar: 'Calendar',
    notifications: 'Notifications',
    friends: 'Friends',
    account: 'Account',
    about: 'About',
  }[section];
  const [cacheBusy, setCacheBusy] = useState(false);
  const [cacheMessage, setCacheMessage] = useState('');
  const [linkMessage, setLinkMessage] = useState('');

  const toggle = (key: ToggleSetting, value: boolean) => setSetting(key, value);

  const clearSavedCache = async () => {
    setCacheBusy(true);
    setCacheMessage('');
    try {
      await clearCache();
      setCacheMessage('Cached content was cleared. Your account and preferences are unchanged.');
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Storage could not be updated.';
      setCacheMessage(`Could not clear cached content: ${detail}`);
    } finally {
      setCacheBusy(false);
    }
  };

  const openExternalLink = async (url: string) => {
    setLinkMessage('');
    try {
      await Linking.openURL(url);
    } catch {
      setLinkMessage('Unable to open that link. Check your connection and try again.');
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}>
      <AppBar title={title} onMenuPress={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        {section === 'appearance' ? (
          <>
            <Group title="Appearance" description="Choose a look that feels right for you.">
              <View style={styles.labelRow}>
                <AppText size={theme.fontSize.normal} color={theme.brush.text}>
                  Theme
                </AppText>
                <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
                  {settings.themeMode === 'dark' ? 'Dark' : 'Light'}
                </AppText>
              </View>
              <View style={styles.choiceRow}>
                <Choice
                  label="Light"
                  selected={settings.themeMode === 'light'}
                  onPress={() => updateSettings({ themeMode: 'light' })}
                />
                <Choice
                  label="Dark"
                  selected={settings.themeMode === 'dark'}
                  onPress={() => updateSettings({ themeMode: 'dark' })}
                />
              </View>

              <View style={[styles.labelRow, styles.accentLabelRow]}>
                <AppText size={theme.fontSize.normal} color={theme.brush.text}>
                  Accent color
                </AppText>
                <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
                  {ACCENTS.find((accent) => accent.key === settings.accent)?.label}
                </AppText>
              </View>
              <View style={styles.accentRow}>
                {ACCENTS.map((accent) => {
                  const selected = settings.accent === accent.key;
                  return (
                    <Ripple
                      key={accent.key}
                      accessibilityRole="radio"
                      accessibilityLabel={`${accent.label} accent`}
                      accessibilityState={{ selected }}
                      onPress={() => updateSettings({ accent: accent.key })}
                      style={[
                        styles.accentChoice,
                        {
                          backgroundColor: accent.base,
                          borderColor: selected ? theme.brush.text : theme.brush.detailsGeneralBorder,
                        },
                      ]}
                    >
                      {selected ? <AppIcon name="ok" size={16} color="#fff" /> : null}
                    </Ripple>
                  );
                })}
              </View>
            </Group>
            <Group title="Anime cards" description="Choose which details appear on cards and how they are shaped.">
              <ToggleRow
                title="Rounded card corners"
                description="Use rounded corners on anime cards in lists and the calendar."
                value={settings.roundedAnimeCards}
                onValueChange={(value) => toggle('roundedAnimeCards', value)}
              />
              <ToggleRow
                title="Show progress details"
                description="Show status, watched progress, and score details on anime cards."
                value={settings.cardShowProgressDetails}
                onValueChange={(value) => toggle('cardShowProgressDetails', value)}
              />
              <ToggleRow
                title="Show episode count"
                description="Display the available episode count on list cards."
                value={settings.cardShowEpisodeCount}
                onValueChange={(value) => toggle('cardShowEpisodeCount', value)}
              />
              <ToggleRow
                title="Show airing information"
                description="Display broadcast day and time information on cards."
                value={settings.cardShowAiringInfo}
                onValueChange={(value) => toggle('cardShowAiringInfo', value)}
              />
            </Group>
          </>
        ) : section === 'general' ? (
          <>
            <Group title="Start screen" description="Choose which library opens when you enter the app.">
              <View style={styles.choiceRow}>
                <Choice
                  label="Anime"
                  selected={settings.defaultMenuTab === 'anime'}
                  onPress={() => updateSettings({ defaultMenuTab: 'anime' })}
                />
                <Choice
                  label="Manga"
                  selected={settings.defaultMenuTab === 'manga'}
                  onPress={() => updateSettings({ defaultMenuTab: 'manga' })}
                />
              </View>
            </Group>
            <Group title="Lists and content" description="Set your preferred list layout and behavior.">
              <ToggleRow
                title="Hide Manga section"
                description="Remove Manga shortcuts from the navigation drawer."
                value={settings.hideMangaSection}
                onValueChange={(value) => toggle('hideMangaSection', value)}
              />
              <ToggleRow
                title="Sort lists ascending"
                description="Use ascending order for the selected list sort."
                value={settings.listSortAscending}
                onValueChange={(value) => toggle('listSortAscending', value)}
              />
              <ToggleRow
                title="Pull to refresh"
                description="Allow supported lists to reload when pulled down."
                value={settings.pullToRefreshEnabled}
                onValueChange={(value) => toggle('pullToRefreshEnabled', value)}
              />
              <ToggleRow
                title="Prefer English titles"
                description="Use English alternative titles when available."
                value={settings.preferEnglishTitles}
                onValueChange={(value) => toggle('preferEnglishTitles', value)}
              />
            </Group>
            <Group title="Cached content" description="Keep recent data on this device for quicker loading.">
              <ToggleRow
                title="Use content cache"
                description="Save fetched content locally when available."
                value={settings.cacheEnabled}
                onValueChange={(value) => toggle('cacheEnabled', value)}
              />
              <Ripple
                accessibilityRole="button"
                accessibilityState={{ disabled: cacheBusy }}
                disabled={cacheBusy}
                onPress={() => void clearSavedCache()}
                style={[
                  styles.actionButton,
                  { backgroundColor: theme.brush.animeItemBackground, opacity: cacheBusy ? 0.6 : 1 },
                ]}
              >
                <AppIcon name="trash" size={19} color={theme.accentColor} />
                <AppText size={theme.fontSize.normal} weight="medium" color={theme.brush.text}>
                  {cacheBusy ? 'Clearing cache…' : 'Clear cached content'}
                </AppText>
              </Ripple>
              {cacheMessage ? (
                <AppText
                  accessibilityRole="alert"
                  size={theme.fontSize.small}
                  color={cacheMessage.startsWith('Could not') ? '#D64545' : theme.brush.settingsSubtitle}
                  style={styles.actionMessage}
                >
                  {cacheMessage}
                </AppText>
              ) : null}
            </Group>
          </>
        ) : section === 'calendar' ? (
          <Group title="Calendar behavior" description="Shape the weekly schedule around your preferences.">
            <ToggleRow
              title="Include watching anime"
              description="Show currently watching anime in the schedule."
              value={settings.calendarIncludeWatching}
              onValueChange={(value) => toggle('calendarIncludeWatching', value)}
            />
            <ToggleRow
              title="Include planned anime"
              description="Show plan-to-watch anime in the schedule."
              value={settings.calendarIncludePlanned}
              onValueChange={(value) => toggle('calendarIncludePlanned', value)}
            />
            <ToggleRow
              title="Include all airing anime"
              description="Show every currently airing TV anime, even outside your list. This overrides the Watching and Planned filters."
              value={settings.calendarIncludeAllAiring}
              onValueChange={(value) => toggle('calendarIncludeAllAiring', value)}
            />
            <ToggleRow
              title="Start week on Monday"
              description="Order calendar days Monday through Sunday."
              value={settings.calendarMondayFirst}
              onValueChange={(value) => toggle('calendarMondayFirst', value)}
            />
            <ToggleRow
              title="Open on today's schedule"
              description="Select today's tab instead of the weekly summary."
              value={settings.calendarStartOnToday}
              onValueChange={(value) => toggle('calendarStartOnToday', value)}
            />
            <ToggleRow
              title="Hide empty days"
              description="Only show weekdays that have scheduled anime."
              value={settings.calendarRemoveEmptyDays}
              onValueChange={(value) => toggle('calendarRemoveEmptyDays', value)}
            />
          </Group>
        ) : section === 'account' ? (
          <Group title="MyAnimeList account" description="View the account connected to this app.">
            <InfoPanel
              icon={auth.authenticated ? 'account' : 'login'}
              title={auth.authenticated ? `Signed in as ${auth.username}` : 'Not signed in'}
              description={
                auth.authenticated
                  ? auth.userId !== null
                    ? `MyAnimeList user ID: ${auth.userId}`
                    : 'Your MyAnimeList account is connected.'
                  : 'Sign in to sync your lists and personalize your experience.'
              }
            />
            {auth.authenticated ? (
              <ExternalLink
                icon="globe"
                title="Open MyAnimeList profile"
                subtitle={`myanimelist.net/profile/${auth.username}`}
                onPress={() =>
                  void openExternalLink(
                    `https://myanimelist.net/profile/${encodeURIComponent(auth.username)}`,
                  )
                }
              />
            ) : null}
            {linkMessage ? (
              <AppText size={theme.fontSize.small} color="#D64545" style={styles.actionMessage}>
                {linkMessage}
              </AppText>
            ) : null}
            <Ripple
              accessibilityRole="button"
              onPress={() => router.push('/login')}
              style={[styles.primaryAction, { backgroundColor: theme.accentDark }]}
            >
              <AppText color="#fff" weight="medium">
                {auth.authenticated ? 'Reconnect MyAnimeList' : 'Sign in to MyAnimeList'}
              </AppText>
              <AppIcon name="go" size={18} color="#fff" />
            </Ripple>
          </Group>
        ) : section === 'about' ? (
          <>
            <View style={[styles.aboutHero, { backgroundColor: theme.brush.hamburgerInnerBackground }]}>
              <View style={[styles.aboutIcon, { backgroundColor: theme.accentOpaque }]}>
                <AppIcon name="info" size={28} color={theme.accentColor} />
              </View>
              <AppText size={theme.fontSize.big} weight="medium" color={theme.brush.text}>
                MyAL Client
              </AppText>
              <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
                Version {packageJson.version}
              </AppText>
              <AppText
                size={theme.fontSize.normal}
                color={theme.brush.text}
                style={styles.aboutIntro}
              >
                A community-built mobile companion for exploring and managing your anime and manga on MyAnimeList.
              </AppText>
            </View>

            <Group title="Made for your library" description="Keep up with the series and stories you care about.">
              <InfoPanel
                icon="list"
                title="Anime and manga lists"
                description="Browse your library and keep track of your progress."
              />
              <InfoPanel
                icon="calendar"
                title="Discover and plan"
                description="Explore seasonal titles, recommendations, and airing schedules."
              />
              <InfoPanel
                icon="feeds"
                title="Community and activity"
                description="Check your profile, history, forums, and available community features."
              />
            </Group>

            <Group title="Your data" description="A quick overview of how the app handles local data.">
              <InfoPanel
                icon="lock"
                title="Account credentials"
                description="MyAnimeList sign-in credentials are stored using the device's secure storage."
              />
              <InfoPanel
                icon="save_local"
                title="Preferences and cache"
                description="Settings and cached responses are kept on this device. Clear cached content from General without signing out."
              />
              <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle} style={styles.disclaimer}>
                MyAL Client is an unofficial project and is not affiliated with or endorsed by MyAnimeList.
              </AppText>
            </Group>

            <Group title="App updates" description={`Current version: ${packageJson.version}`}>
              <ToggleRow
                title="Check for updates automatically"
                description="Silently check GitHub on launch and when you return to the app, at most once per day."
                value={settings.autoCheckForUpdates}
                onValueChange={(value) => toggle('autoCheckForUpdates', value)}
              />
              <InfoPanel
                icon="info"
                title={
                  appUpdate.latestRelease
                    ? `Version ${appUpdate.latestRelease.version} is available`
                    : appUpdate.checking
                      ? 'Checking GitHub releases'
                      : 'Update check'
                }
                description={
                  appUpdate.error ??
                  (appUpdate.latestRelease
                    ? 'Open the release page to view the update and its installation files.'
                    : appUpdate.checking
                      ? 'The check runs quietly in the background.'
                      : appUpdate.lastCheckedAt
                        ? `No newer release found. Last checked ${new Date(appUpdate.lastCheckedAt).toLocaleString()}.`
                        : 'Checks run when the app opens or returns to the foreground. The operating system may pause checks while the app is backgrounded.')
                }
              />
              {appUpdate.latestRelease ? (
                <ExternalLink
                  icon="go"
                  title="View available release"
                  subtitle={appUpdate.latestRelease.tag}
                  onPress={() => void openExternalLink(appUpdate.latestRelease!.url)}
                />
              ) : null}
              <Ripple
                accessibilityRole="button"
                accessibilityState={{ disabled: appUpdate.checking }}
                disabled={appUpdate.checking}
                onPress={() => void checkForAppUpdate(true)}
                style={[
                  styles.updateCheckButton,
                  {
                    backgroundColor: theme.brush.animeItemBackground,
                    opacity: appUpdate.checking ? 0.6 : 1,
                  },
                ]}
              >
                <AppText size={theme.fontSize.normal} weight="medium" color={theme.brush.text}>
                  {appUpdate.checking ? 'Checking…' : 'Check GitHub now'}
                </AppText>
                <AppIcon name="search" size={18} color={theme.accentColor} />
              </Ripple>
              {linkMessage ? (
                <AppText size={theme.fontSize.small} color="#D64545" style={styles.actionMessage}>
                  {linkMessage}
                </AppText>
              ) : null}
            </Group>

            <Group title="Project links" description="Explore the source or visit the MyAnimeList website.">
              <ExternalLink
                icon="globe"
                title="MyAnimeList"
                subtitle="myanimelist.net"
                onPress={() => void openExternalLink('https://myanimelist.net/')}
              />
              <ExternalLink
                icon="code"
                title="Source code"
                subtitle="github.com/Codescorpio14/MyAL-client"
                onPress={() => void openExternalLink('https://github.com/Codescorpio14/MyAL-client')}
              />
              <ExternalLink
                icon="help"
                title="Report a problem"
                subtitle="Open the project issue tracker"
                onPress={() =>
                  void openExternalLink('https://github.com/Codescorpio14/MyAL-client/issues/new')
                }
              />
              {linkMessage ? (
                <AppText size={theme.fontSize.small} color="#D64545" style={styles.actionMessage}>
                  {linkMessage}
                </AppText>
              ) : null}
              <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle} style={styles.license}>
                Open source under the GNU GPL-3.0-only license.
              </AppText>
            </Group>
          </>
        ) : section === 'notifications' ? (
          <Group title="Notifications" description="What is currently supported in MyAL Client.">
            <InfoPanel
              icon="notification"
              title="Push notifications aren't available yet"
              description="This app does not currently register for push alerts. No notification controls are shown until they can be applied reliably."
            />
          </Group>
        ) : (
          <Group title="Friends" description="Friend activity and feed preferences.">
            <InfoPanel
              icon="club"
              title="Friend feed controls aren't available yet"
              description="The MyAnimeList friends feed is not currently supported here. This section will gain controls when the feature is available."
            />
          </Group>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 28 },
  group: { paddingHorizontal: 15, paddingVertical: 15, borderRadius: 16 },
  groupTitle: { marginBottom: 5 },
  groupDescription: { marginBottom: 10, lineHeight: 19 },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  accentLabelRow: { marginTop: 1 },
  choiceRow: { flexDirection: 'row', gap: 9, marginBottom: 12 },
  choice: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 12,
    gap: 7,
  },
  accentRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingVertical: 3 },
  accentChoice: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderRadius: 19,
  },
  toggleRow: {
    minHeight: 67,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  toggleCopy: { flex: 1, paddingVertical: 10, paddingRight: 12, gap: 3 },
  actionButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    gap: 10,
  },
  actionMessage: { marginTop: 9, lineHeight: 19 },
  updateCheckButton: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    gap: 8,
  },
  infoPanel: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 6,
    padding: 11,
    borderRadius: 12,
    gap: 11,
  },
  infoIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 11,
  },
  infoCopy: { flex: 1, gap: 4, paddingTop: 1 },
  externalLink: {
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  externalCopy: { flex: 1, gap: 3 },
  primaryAction: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    borderRadius: 12,
    gap: 8,
  },
  aboutHero: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 22,
    borderRadius: 18,
  },
  aboutIcon: {
    width: 58,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    borderRadius: 18,
  },
  aboutIntro: { marginTop: 10, textAlign: 'center', lineHeight: 21 },
  disclaimer: { marginTop: 12, lineHeight: 19 },
  license: { marginTop: 12 },
});
