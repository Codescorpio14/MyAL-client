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

export interface SearchBarTextAction {
  text: string;
  label: string;
  onPress: () => void;
}

interface FloatingSearchBarProps {
  placeholder: string;
  value?: string;
  onChangeText?: (value: string) => void;
  onPress?: () => void;
  leadingAction?: SearchBarTextAction;
  actions?: SearchBarAction[];
  above?: React.ReactNode;
  flat?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function FloatingSearchBar({
  placeholder,
  value = "",
  onChangeText,
  onPress,
  leadingAction,
  actions = [],
  above,
  flat = false,
  style,
}: FloatingSearchBarProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.container,
        flat && styles.flatContainer,
        flat && { backgroundColor: theme.brush.appBars },
        { paddingTop: insets.top + (flat ? 0 : 8) },
        style,
      ]}
    >
      {above}
      <View
        style={[
          styles.bar,
          flat && styles.flatBar,
          {
            backgroundColor: flat ? theme.brush.appBars : theme.brush.hamburgerInnerBackground,
            shadowColor: "#000",
          },
        ]}
      >
        {leadingAction ? (
          <Ripple
            accessibilityRole="button"
            accessibilityLabel={leadingAction.label}
            onPress={leadingAction.onPress}
            style={[
              styles.leadingAction,
              { backgroundColor: theme.brush.hamburgerInnerBackground },
            ]}
          >
            <AppText
              size={theme.fontSize.small}
              weight="medium"
              color={theme.accentColor}
              numberOfLines={1}
            >
              {leadingAction.text}
            </AppText>
            <View
              style={[
                styles.leadingChevron,
                { borderColor: theme.accentColor },
              ]}
            />
          </Ripple>
        ) : null}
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
          <View
            style={[
              styles.searchInputContainer,
              { backgroundColor: theme.brush.hamburgerInnerBackground },
            ]}
          >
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
          </View>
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
  flatContainer: {
    paddingHorizontal: 0,
    paddingBottom: 0,
    gap: 0,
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
  flatBar: {
    borderRadius: 0,
    elevation: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 0 },
    paddingLeft: 4,
    paddingRight: 4,
  },
  leadingAction: {
    minWidth: 76,
    maxWidth: 108,
    height: 36,
    paddingHorizontal: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: 10,
  },
  leadingChevron: {
    width: 7,
    height: 7,
    marginTop: -4,
    borderRightWidth: 1.5,
    borderBottomWidth: 1.5,
    transform: [{ rotate: "45deg" }],
  },
  searchInputContainer: {
    flex: 1,
    minWidth: 0,
    height: 38,
    marginHorizontal: 6,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 19,
  },
  input: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 4,
    paddingHorizontal: 8,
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
