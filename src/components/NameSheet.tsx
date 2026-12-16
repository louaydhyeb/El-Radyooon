import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { LIST_NAME_MAX, normalizeListName } from '../store/listsStore';
import { colors, fonts, radii } from '../theme/tokens';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';

type Props = {
  visible: boolean;
  title: string;
  placeholder: string;
  confirmLabel: string;
  cancelLabel: string;
  initialValue?: string;
  onSubmit: (name: string) => void;
  onClose: () => void;
};

export function NameSheet({
  visible,
  title,
  placeholder,
  confirmLabel,
  cancelLabel,
  initialValue = '',
  onSubmit,
  onClose,
}: Props) {
  const [value, setValue] = useState(initialValue);
  const name = normalizeListName(value);

  const submit = () => {
    if (!name) {
      return;
    }
    onSubmit(name);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <PressableScale accessibilityLabel={cancelLabel} onPress={onClose} style={styles.close}>
              <Icon name="close" size={18} color={colors.onSurfaceVariant} />
            </PressableScale>
          </View>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder={placeholder}
            placeholderTextColor={colors.white40}
            maxLength={LIST_NAME_MAX}
            autoFocus
            autoCapitalize="sentences"
            returnKeyType="done"
            onSubmitEditing={submit}
            selectionColor={colors.primaryFixed}
            style={styles.input}
          />
          <PressableScale
            accessibilityLabel={confirmLabel}
            disabled={!name}
            onPress={submit}
            style={[styles.confirm, !name && styles.confirmDisabled]}
          >
            <Text style={styles.confirmText}>{confirmLabel}</Text>
          </PressableScale>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  sheet: {
    backgroundColor: colors.surfaceContainerLow,
    borderTopLeftRadius: radii.card,
    borderTopRightRadius: radii.card,
    paddingHorizontal: 20,
    paddingBottom: 28,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    gap: 12,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.white20,
    alignSelf: 'center',
    marginTop: 10,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 20,
    color: colors.onSurface,
    textAlign: 'left',
    flex: 1,
  },
  close: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    minHeight: 48,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    fontFamily: fonts.hanken.medium,
    fontSize: 16,
    color: colors.onSurface,
    textAlign: 'left',
  },
  confirm: {
    minHeight: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDisabled: {
    opacity: 0.35,
  },
  confirmText: {
    fontFamily: fonts.hanken.bold,
    fontSize: 15,
    color: colors.onPrimaryFixed,
  },
});
