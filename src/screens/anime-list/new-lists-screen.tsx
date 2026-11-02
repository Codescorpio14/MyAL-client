import React, { useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";

import { currentSeason } from "@/api/library";
import { WorkMode } from "@/api/types";
import { AppText } from "@/components/ui/app-text";
import { Ripple } from "@/components/ui/ripple";
import { AnimeListScreen } from "@/screens/anime-list/anime-list-screen";
import { seasonLabel } from "@/screens/anime-list/list-config";
import { useTheme } from "@/theme/theme-context";

type SeasonName = "winter" | "spring" | "summer" | "fall";

const SEASONS: SeasonName[] = ["winter", "spring", "summer", "fall"];
const CATEGORIES: { key: WorkMode; label: string }[] = [
  { key: "SeasonalAnime", label: "Seasonal Anime" },
  { key: "TopAnime", label: "Top Anime" },
  { key: "TopManga", label: "Top Manga" },
];

function shiftSeason(season: { year: number; name: SeasonName }, offset: number) {
  const index = season.year * SEASONS.length + SEASONS.indexOf(season.name) + offset;
  return {
    year: Math.floor(index / SEASONS.length),
    name: SEASONS[(index % SEASONS.length + SEASONS.length) % SEASONS.length],
  };
}

function SeasonPicker({
  visible,
  current,
  onSelect,
  onClose,
}: {
  visible: boolean;
  current: { year: number; name: SeasonName };
  onSelect: (season: { year: number; name: SeasonName }) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [year, setYear] = useState(current.year);
  const years = Array.from({ length: 11 }, (_, index) => current.year + 2 - index);

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.modalRoot}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[styles.dialog, { backgroundColor: theme.brush.flyoutBackground }]}>
          <AppText size={theme.fontSize.dialogTitle} color={theme.brush.text}>
            Choose a season
          </AppText>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.years}
          >
            {years.map((itemYear) => (
              <Ripple
                key={itemYear}
                accessibilityRole="button"
                onPress={() => setYear(itemYear)}
                style={[
                  styles.year,
                  {
                    backgroundColor:
                      year === itemYear
                        ? theme.accentColor
                        : theme.brush.animeItemInnerBackground,
                  },
                ]}
              >
                <AppText
                  size={theme.fontSize.normal}
                  color={year === itemYear ? "#fff" : theme.brush.text}
                >
                  {itemYear}
                </AppText>
              </Ripple>
            ))}
          </ScrollView>
          <View style={styles.seasons}>
            {SEASONS.map((name) => {
              const selected = current.year === year && current.name === name;
              return (
                <Ripple
                  key={name}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => onSelect({ year, name })}
                  style={[
                    styles.season,
                    {
                      backgroundColor: selected
                        ? theme.accentColor
                        : theme.brush.animeItemInnerBackground,
                    },
                  ]}
                >
                  <AppText
                    size={theme.fontSize.medium}
                    color={selected ? "#fff" : theme.brush.text}
                  >
                    {name.charAt(0).toUpperCase() + name.slice(1)}
                  </AppText>
                </Ripple>
              );
            })}
          </View>
          <Ripple onPress={onClose} style={styles.cancel}>
            <AppText size={theme.fontSize.normal} color={theme.accentColor}>
              CANCEL
            </AppText>
          </Ripple>
        </View>
      </View>
    </Modal>
  );
}

export function NewListsScreen() {
  const theme = useTheme();
  const initialSeason = currentSeason();
  const [mode, setMode] = useState<WorkMode>("SeasonalAnime");
  const [season, setSeason] = useState<{ year: number; name: SeasonName }>({
    year: initialSeason.year,
    name: initialSeason.season,
  });
  const [seasonPickerOpen, setSeasonPickerOpen] = useState(false);

  return (
    <View style={styles.root}>
      <AnimeListScreen
        initialMode={mode}
        season={season}
        header={
          <View style={[styles.header, { backgroundColor: theme.brush.deepBackground }]}>
            <View
              style={[
                styles.categories,
                { backgroundColor: theme.brush.hamburgerInnerBackground },
              ]}
            >
              {CATEGORIES.map((category) => {
                const selected = mode === category.key;
                return (
                  <Ripple
                    key={category.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected }}
                    onPress={() => setMode(category.key)}
                    style={[
                      styles.category,
                      { backgroundColor: selected ? theme.accentDark : "transparent" },
                    ]}
                  >
                    <AppText
                      size={theme.fontSize.small}
                      weight="medium"
                      color={selected ? "#fff" : theme.brush.text}
                      numberOfLines={1}
                    >
                      {category.label}
                    </AppText>
                  </Ripple>
                );
              })}
            </View>
            {mode === "SeasonalAnime" ? (
              <View style={styles.seasonRow}>
                <Ripple
                  accessibilityRole="button"
                  accessibilityLabel="Previous season"
                  onPress={() => setSeason((value) => shiftSeason(value, -1))}
                  style={styles.adjacentSeason}
                >
                  <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
                    ‹ {seasonLabel(shiftSeason(season, -1).name, shiftSeason(season, -1).year)}
                  </AppText>
                </Ripple>
                <Ripple
                  accessibilityRole="button"
                  accessibilityLabel={`Choose season, ${seasonLabel(season.name, season.year)}`}
                  onPress={() => setSeasonPickerOpen(true)}
                  style={[
                    styles.currentSeason,
                    { backgroundColor: theme.brush.hamburgerInnerBackground },
                  ]}
                >
                  <AppText size={theme.fontSize.small} weight="medium" color={theme.accentColor}>
                    {seasonLabel(season.name, season.year)} ▾
                  </AppText>
                </Ripple>
                <Ripple
                  accessibilityRole="button"
                  accessibilityLabel="Next season"
                  onPress={() => setSeason((value) => shiftSeason(value, 1))}
                  style={[styles.adjacentSeason, styles.nextSeason]}
                >
                  <AppText size={theme.fontSize.small} color={theme.brush.settingsSubtitle}>
                    {seasonLabel(shiftSeason(season, 1).name, shiftSeason(season, 1).year)} ›
                  </AppText>
                </Ripple>
              </View>
            ) : null}
          </View>
        }
      />
      <SeasonPicker
        key={`${season.year}-${season.name}`}
        visible={seasonPickerOpen}
        current={season}
        onSelect={(next) => {
          setSeason(next);
          setSeasonPickerOpen(false);
        }}
        onClose={() => setSeasonPickerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 12, paddingBottom: 8, gap: 8 },
  categories: { flexDirection: "row", padding: 4, borderRadius: 22 },
  category: {
    flex: 1,
    minHeight: 38,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 5,
    borderRadius: 18,
  },
  seasonRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  adjacentSeason: { flex: 1, minWidth: 0, minHeight: 38, justifyContent: "center" },
  nextSeason: { alignItems: "flex-end" },
  currentSeason: {
    minHeight: 38,
    minWidth: 110,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    borderRadius: 20,
  },
  modalRoot: {
    flex: 1,
    backgroundColor: "#00000099",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  dialog: { width: "100%", maxWidth: 360, borderRadius: 16, padding: 20, gap: 16, elevation: 8 },
  years: { gap: 8, paddingVertical: 2 },
  year: { minWidth: 64, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 20 },
  seasons: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  season: { flexGrow: 1, minWidth: "46%", minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 12 },
  cancel: { minHeight: 40, alignItems: "flex-end", justifyContent: "center" },
});
