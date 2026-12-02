import { useLocalSearchParams } from "expo-router";
import React from "react";

import { WorkMode } from "@/api/types";
import { NewListsScreen } from "@/screens/anime-list/new-lists-screen";

export default function SeasonalRoute() {
  const { category } = useLocalSearchParams<{ category?: string }>();
  const initialMode: WorkMode =
    category === "TopAnime" || category === "TopManga" ? category : "SeasonalAnime";

  return <NewListsScreen key={initialMode} initialMode={initialMode} />;
}
