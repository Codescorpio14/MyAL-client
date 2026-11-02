import React from "react";
import {
  StyleProp,
  StyleSheet,
  TextInput,
  View,
  ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon, IconName } from "@/components/ui/app-icons";
import { AppText } from "@/components/ui/app-text";
import { Ripple } from "@/components/ui/ripple";
import { useTheme } from "@/theme/theme-context";

export interface SearchBarAction {
  icon: IconName;
  label: string;
  onPress: () => void;
}

interface FloatingSearchBarProps {
  placeholder: string;
  value?: string;
  onChangeText?: (value: string) => void;
  onPress?: () => void;
  actions?: SearchBarAction[];
  above?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function FloatingSearchBar({
  placeholder,
  value = "",
  onChangeText,
  onPress,
  actions = [],
  above,
  style,
}: FloatingSearchBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.container, { paddingTop: insets.top + 8 }, style]}>
      {above}
      <View
        style={[
          styles.bar,
          {
            backgroundColor: theme.brush.hamburgerInnerBackground,
            shadowColor: "#000",
          },
        ]}
      >
        {onPress ? (
          <Ripple
            accessibilityRole="button"
            accessibilityLabel={placeholder}
            onPress={onPress}
            style={styles.searchLink}
          >
            <AppIcon name="search" size={21} color={theme.brush.settingsSubtitle} />
            <AppText
              size={theme.fontSize.normal}
              color={theme.brush.settingsSubtitle}
              style={styles.placeholder}
              numberOfLines={1}
            >
              {placeholder}
            </AppText>
          </Ripple>
        ) : (
          <>
            <AppIcon name="search" size={21} color={theme.brush.settingsSubtitle} />
            <TextInput
              accessibilityLabel={placeholder}
              value={value}
              onChangeText={onChangeText}
              placeholder={placeholder}
              placeholderTextColor={theme.brush.settingsSubtitle}
              selectionColor={theme.accentColor}
              returnKeyType="search"
              style={[styles.input, { color: theme.brush.text }]}
            />
          </>
        )}
        {actions.map((action) => (
          <Ripple
            key={action.label}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={action.onPress}
            style={styles.action}
          >
            <AppIcon name={action.icon} size={21} color={theme.brush.text} />
          </Ripple>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 14,
    paddingBottom: 8,
    gap: 10,
  },
  bar: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 15,
    paddingRight: 5,
    borderRadius: 28,
    elevation: 8,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
  },
  input: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 8,
    paddingHorizontal: 10,
    fontSize: 14,
  },
  searchLink: {
    flex: 1,
    minWidth: 0,
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  placeholder: { flex: 1 },
  action: {
    width: 40,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 21,
  },
});
