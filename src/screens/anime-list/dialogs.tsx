import React from 'react';
import { Modal, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { AppIcon, IconName } from '@/components/ui/app-icons';
import { Ripple } from '@/components/ui/ripple';
import { useTheme } from '@/theme/theme-context';

export interface DialogOption {
  key: string;
  label: string;
  icon?: IconName;
}

/**
 * Port of `AnimeUpdateDialogBuilder.BuildStatusDialog` / `BuildScoreDialog` —
 * an AlertDialog with a single-choice list (10dp corners like `dialog_bg`).
 */
export function OptionsDialog({
  visible,
  title,
  options,
  selectedKey,
  onSelect,
  onCancel,
}: {
  visible: boolean;
  title: string;
  options: DialogOption[];
  selectedKey?: string;
  onSelect: (key: string) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  if (!visible) return null;

  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <View style={styles.scrim}>
        <View style={[styles.dialog, { backgroundColor: theme.brush.flyoutBackground }]}>
          <AppText size={theme.fontSize.dialogTitle} color={theme.brush.text} style={styles.dialogTitle}>
            {title}
          </AppText>

          <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator>
            {options.map((option) => {
              const selected = option.key === selectedKey;
              return (
                <Ripple
                  key={option.key}
                  onPress={() => onSelect(option.key)}
                  style={[
                    styles.optionRow,
                    selected ? { backgroundColor: theme.brush.selectedDialogItem } : null,
                  ]}>
                  {option.icon ? (
                    <AppIcon
                      name={option.icon}
                      size={24}
                      color={selected ? theme.accentColor : theme.brush.text}
                      style={{ marginRight: 16 }}
                    />
                  ) : null}
                  <AppText
                    size={theme.fontSize.medium}
                    color={selected ? theme.accentColor : theme.brush.text}
                    style={styles.optionLabel}
                    numberOfLines={2}
                  >
                    {option.label}
                  </AppText>
                </Ripple>
              );
            })}
          </ScrollView>

          <View style={styles.buttonRow}>
            <Ripple onPress={onCancel} style={styles.dialogButton}>
              <AppText size={theme.fontSize.normal} color={theme.accentColor} style={styles.buttonLabel}>
                CANCEL
              </AppText>
            </Ripple>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Port of `AnimeUpdateDialogBuilder.BuildWatchedDialog` — pick an episode /
 * chapter progress with -/+ and OK.
 */
export function ProgressDialog({
  title,
  value,
  total,
  onConfirm,
  onCancel,
}: {
  title: string;
  value: number;
  total?: number;
  onConfirm: (value: number) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [inputValue, setInputValue] = React.useState(String(value));

  const boundValue = (next: number) => {
    const whole = Math.max(0, Math.floor(next));
    return typeof total === 'number' && Number.isFinite(total) && total > 0
      ? Math.min(total, whole)
      : whole;
  };
  const currentValue = boundValue(inputValue ? Number(inputValue) : 0);
  const dec = () => setInputValue(String(boundValue(currentValue - 1)));
  const inc = () => setInputValue(String(boundValue(currentValue + 1)));
  const changeInput = (text: string) => {
    const digits = text.replace(/\D/g, '').slice(0, 9);
    setInputValue(digits);
  };
  const confirm = () => {
    const next = boundValue(inputValue ? Number(inputValue) : 0);
    onConfirm(next);
  };

  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <View style={styles.scrim}>
        <View style={[styles.dialog, { backgroundColor: theme.brush.flyoutBackground }]}>
          <AppText size={theme.fontSize.dialogTitle} color={theme.brush.text} style={styles.dialogTitle}>
            {title}
          </AppText>

          <View style={styles.stepperRow}>
            <Ripple onPress={dec} borderless style={[styles.stepBtn, { backgroundColor: theme.accentDark }]}>
              <AppIcon name="minus" size={24} color="#fff" />
            </Ripple>

            <View style={styles.progressInputRow}>
              <TextInput
                accessibilityLabel={title}
                value={inputValue}
                onChangeText={changeInput}
                keyboardType="number-pad"
                returnKeyType="done"
                onSubmitEditing={confirm}
                selectTextOnFocus
                maxLength={9}
                style={[
                  styles.progressInput,
                  {
                    color: theme.brush.text,
                    backgroundColor: theme.brush.deepBackground,
                    borderColor: theme.brush.detailsGeneralBorder,
                  },
                ]}
              />
              {total ? (
                <AppText size={theme.fontSize.normal} color={theme.brush.settingsSubtitle}>
                  /{total}
                </AppText>
              ) : null}
            </View>

            <Ripple onPress={inc} borderless style={[styles.stepBtn, { backgroundColor: theme.accentDark }]}>
              <AppIcon name="add" size={24} color="#fff" />
            </Ripple>
          </View>

          <View style={styles.buttonRow}>
            <Ripple onPress={onCancel} style={styles.dialogButton}>
              <AppText size={theme.fontSize.normal} color={theme.accentColor} style={styles.buttonLabel}>
                CANCEL
              </AppText>
            </Ripple>
            <Ripple onPress={confirm} style={styles.dialogButton}>
              <AppText size={theme.fontSize.normal} color={theme.accentColor} style={styles.buttonLabel}>
                OK
              </AppText>
            </Ripple>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: '#00000099',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  dialog: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 10,
    elevation: 8,
    paddingBottom: 4,
  },
  dialogTitle: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 20,
    paddingVertical: 6,
  },
  optionLabel: { flex: 1, flexShrink: 1 },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 20,
  },
  progressInputRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  progressInput: {
    width: 84,
    height: 48,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 6,
    fontSize: 20,
    textAlign: 'center',
  },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 4,
  },
  dialogButton: {
    paddingHorizontal: 12,
    minHeight: 44,
    justifyContent: 'center',
  },
  buttonLabel: { letterSpacing: 0.8 },
});
