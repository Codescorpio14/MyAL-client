import { router, useLocalSearchParams, usePathname } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppBar } from '@/components/shell/app-bar';
import { useOpenDrawer } from '@/components/shell/use-open-drawer';
import { AppIcon } from '@/components/ui/app-icons';
import { AppText } from '@/components/ui/app-text';
import { EmptyState, LoadingOverlay } from '@/components/ui/overlays';
import { RemoteImage } from '@/components/ui/remote-image';
import { Ripple } from '@/components/ui/ripple';
import { useAuth } from '@/api/auth';
import { ScrappedCharacter, ScrappedEntry, fetchCharacterDetails } from '@/api/mal-details-scrape';
import { isProfileFavorite } from '@/api/scrape';
import { useTheme } from '@/theme/theme-context';

export function CharacterDetailsScreen() {
  const theme = useTheme();
  const auth = useAuth();
  const openDrawer = useOpenDrawer();
  const { id, title } = useLocalSearchParams<{ id?: string; title?: string }>();
  const pathname = usePathname();
  const stackBase = pathname.startsWith('/anime/') ? '/anime' : pathname.startsWith('/manga/') ? '/manga' : '';
  const detailsPath = stackBase ? `${stackBase}/details` as '/anime/details' | '/manga/details' : '/details';
  const characterId = Number(id);
  const validId = Number.isSafeInteger(characterId) && characterId > 0;
  const [character, setCharacter] = useState<ScrappedCharacter | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [spoilersVisible, setSpoilersVisible] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [favoriteStatusError, setFavoriteStatusError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!validId) return;
    void (async () => {
      setLoading(true);
      try {
        const data = await fetchCharacterDetails(characterId);
        if (!active) return;
        setCharacter(data);
        setFailed(!data.name);
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [characterId, validId]);

  useEffect(() => {
    let active = true;
    if (!validId) return;
    void Promise.resolve()
      .then(() => {
        if (!auth.username) throw new Error('Sign in to load MAL favorites.');
        return isProfileFavorite(auth.username, 'character', characterId);
      })
      .then((value) => {
        if (active) {
          setFavorite(value);
          setFavoriteStatusError(null);
        }
      })
      .catch((cause) => {
        if (active) {
          setFavoriteStatusError(cause instanceof Error ? cause.message : 'Unable to check MAL favorites.');
        }
      });
    return () => {
      active = false;
    };
  }, [auth.username, characterId, validId]);

  return (
    <View style={[styles.root, { backgroundColor: theme.brush.deepBackground }]}>
      <AppBar title={character?.name ?? title ?? 'Character details'} onMenuPress={openDrawer} />
      {character ? (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={[styles.profile, { backgroundColor: theme.brush.detailsUpperBackground }]}>
            <RemoteImage uri={character.imageUrl} style={styles.portrait} />
            <View style={styles.profileText}>
              <AppText size={theme.fontSize.big} color={theme.brush.text}>
                {character.name}
              </AppText>
              <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
                MAL character #{character.id}
              </AppText>
              {character.details.map((detail) => (
                <AppText key={detail} size={theme.fontSize.small} color={theme.accentDark}>
                  {detail}
                </AppText>
              ))}
              <Ripple
                accessibilityRole="button"
                accessibilityLabel={favorite ? 'Remove character from favorites' : 'Add character to favorites'}
                onPress={() =>
                  setFavoriteStatusError(
                    'MAL requires website verification to change favorites. No changes were made.',
                  )
                }
                style={[styles.favoriteButton, { backgroundColor: theme.brush.hamburgerInnerBackground }]}
              >
                <AppIcon name={favorite ? 'favourite' : 'unfavourite'} size={22} color={favorite ? '#FFD54F' : theme.brush.settingsSubtitle} />
              </Ripple>
            </View>
          </View>
          {favoriteStatusError ? (
            <AppText size={theme.fontSize.small} color={theme.semantic.notificationRed}>
              {favoriteStatusError}
            </AppText>
          ) : null}

          {character.biography ? (
            <View style={styles.section}>
              <SectionTitle>Biography</SectionTitle>
              <AppText size={theme.fontSize.normal} color={theme.brush.text} style={[styles.bodyText, { backgroundColor: theme.brush.hamburgerInnerBackground }]}>
                {character.biography}
              </AppText>
            </View>
          ) : null}

          {character.spoilers ? (
            <View style={styles.section}>
              <Ripple
                accessibilityRole="button"
                accessibilityState={{ expanded: spoilersVisible }}
                onPress={() => setSpoilersVisible((visible) => !visible)}
                style={[styles.spoilerToggle, { backgroundColor: theme.brush.hamburgerInnerBackground }]}>
                <SectionTitle>{spoilersVisible ? 'Hide spoilers' : 'Show spoiler information'}</SectionTitle>
                <AppText size={theme.fontSize.normal} color={theme.accentColor}>
                  {spoilersVisible ? '−' : '+'}
                </AppText>
              </Ripple>
              {spoilersVisible ? (
                <AppText size={theme.fontSize.normal} color={theme.brush.text} style={[styles.bodyText, { backgroundColor: theme.brush.hamburgerInnerBackground }]}>
                  {character.spoilers}
                </AppText>
              ) : null}
            </View>
          ) : null}

          <EntrySection title="Animeography" entries={character.animeography} detailsPath={detailsPath} />
          <EntrySection title="Mangaography" entries={character.mangaography} detailsPath={detailsPath} />
        </ScrollView>
      ) : null}
      {failed || !validId ? <EmptyState title="Could not load character details" message={`MAL character #${characterId}`} style={StyleSheet.absoluteFill} /> : null}
      <LoadingOverlay visible={loading && validId} />
    </View>
  );
}

function EntrySection({
  title,
  entries,
  detailsPath,
}: {
  title: string;
  entries: ScrappedEntry[];
  detailsPath: '/anime/details' | '/manga/details' | '/details';
}) {
  const theme = useTheme();
  return (
    <View style={styles.section}>
      <SectionTitle>{title}</SectionTitle>
      {entries.length ? entries.map((entry) => (
        <Ripple
          key={`${entry.kind}-${entry.id}`}
          onPress={() =>
            router.push({
              pathname: detailsPath,
              params: { kind: entry.kind, id: String(entry.id), title: entry.title },
            })
          }
          style={[styles.entry, { backgroundColor: theme.brush.animeItemBackground }]}>
          <RemoteImage uri={entry.imageUrl} style={styles.entryImage} />
          <View style={styles.entryText}>
            <AppText size={theme.fontSize.normal} color={theme.brush.text} numberOfLines={2}>
              {entry.title}
            </AppText>
            {entry.notes ? (
              <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle} numberOfLines={2}>
                {entry.notes}
              </AppText>
            ) : null}
          </View>
        </Ripple>
      )) : (
        <AppText size={theme.fontSize.normal} color={theme.brush.settingsSubtitle}>
          No entries were listed.
        </AppText>
      )}
    </View>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <AppText size={theme.fontSize.medium} color={theme.accentColor} style={styles.sectionTitle}>
      {children}
    </AppText>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingBottom: 24 },
  profile: { flexDirection: 'row', minHeight: 200, padding: 12, borderRadius: 12, margin: 10, gap: 14 },
  portrait: { width: 130, height: 176, borderRadius: 8 },
  profileText: { flex: 1, justifyContent: 'flex-start', paddingTop: 8, gap: 8 },
  favoriteButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-end', marginTop: 'auto' },
  section: { paddingHorizontal: 12, paddingBottom: 8 },
  sectionTitle: { marginTop: 14, marginBottom: 8 },
  bodyText: { lineHeight: 21, padding: 12, borderRadius: 10 },
  spoilerToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderRadius: 10 },
  entry: { flexDirection: 'row', alignItems: 'center', padding: 8, minHeight: 76, marginBottom: 4 },
  entryImage: { width: 54, height: 64 },
  entryText: { flex: 1, paddingHorizontal: 10 },
});
