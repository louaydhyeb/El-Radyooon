import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useT } from '../i18n';
import { useFavoritesStore } from '../store/favoritesStore';
import { LIST_NAME_MAX, listCountKey, normalizeListName, useListsStore } from '../store/listsStore';
import { colors, fonts, radii } from '../theme/tokens';
import type { RadioStation } from '../types/radio';
import { Icon } from './Icon';
import { PressableScale } from './PressableScale';

type AddProps = {
  visible: boolean;
  station: RadioStation | null;
  onClose: () => void;
};

export function AddToListSheet({ visible, station, onClose }: AddProps) {
  const t = useT();
  const lists = useListsStore((s) => s.lists);
  const createList = useListsStore((s) => s.createList);
  const toggleStation = useListsStore((s) => s.toggleStation);
  const listHasStation = useListsStore((s) => s.listHasStation);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState('');
  const name = normalizeListName(draft);
  const showCreate = creating || lists.length === 0;

  const submitCreate = () => {
    if (!name || !station) {
      return;
    }
    const id = createList(name);
    if (id) {
      toggleStation(id, station);
    }
    setDraft('');
    setCreating(false);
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
            <Text style={styles.title} numberOfLines={1}>
              {showCreate ? t('lists.createTitle') : t('lists.sheetTitle')}
            </Text>
            <PressableScale
              accessibilityLabel={t('player.close')}
              onPress={onClose}
              style={styles.close}
            >
              <Icon name="close" size={18} color={colors.onSurfaceVariant} />
            </PressableScale>
          </View>
          {station ? (
            <Text style={styles.hint} numberOfLines={1}>
              {station.name}
            </Text>
          ) : null}
          {showCreate ? (
            <View style={styles.createBlock}>
              {lists.length === 0 ? <Text style={styles.hint}>{t('lists.sheetEmpty')}</Text> : null}
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder={t('lists.namePlaceholder')}
                placeholderTextColor={colors.white40}
                maxLength={LIST_NAME_MAX}
                autoFocus
                autoCapitalize="sentences"
                returnKeyType="done"
                onSubmitEditing={submitCreate}
                selectionColor={colors.primaryFixed}
                style={styles.input}
              />
              <View style={styles.createActions}>
                {lists.length > 0 ? (
                  <PressableScale onPress={() => setCreating(false)} style={styles.secondary}>
                    <Text style={styles.secondaryText}>{t('settings.cancel')}</Text>
                  </PressableScale>
                ) : null}
                <PressableScale
                  disabled={!name}
                  onPress={submitCreate}
                  style={[styles.confirm, !name && styles.confirmDisabled, { flex: 1 }]}
                >
                  <Text style={styles.confirmText}>{t('lists.save')}</Text>
                </PressableScale>
              </View>
            </View>
          ) : (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
              {lists.map((list) => {
                const selected = station ? listHasStation(list.id, station.stationuuid) : false;
                return (
                  <PressableScale
                    key={list.id}
                    onPress={() => {
                      if (station) {
                        toggleStation(list.id, station);
                      }
                    }}
                    style={[styles.option, selected && styles.optionActive]}
                  >
                    <View style={styles.optionText}>
                      <Text
                        style={[styles.optionLabel, selected && styles.optionLabelActive]}
                        numberOfLines={1}
                      >
                        {list.name}
                      </Text>
                      <Text style={styles.optionMeta}>
                        {t(listCountKey(list.stations.length), { count: list.stations.length })}
                      </Text>
                    </View>
                    <Icon
                      name={selected ? 'check' : 'add'}
                      size={18}
                      color={selected ? colors.primaryFixed : colors.onSurfaceVariant}
                    />
                  </PressableScale>
                );
              })}
              <PressableScale onPress={() => setCreating(true)} style={styles.option}>
                <Text style={styles.optionLabel}>{t('lists.create')}</Text>
                <Icon name="playlist-add" size={18} color={colors.primaryFixed} />
              </PressableScale>
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type FavoritesProps = {
  visible: boolean;
  listId: string;
  onClose: () => void;
};

export function AddFavoritesSheet({ visible, listId, onClose }: FavoritesProps) {
  const t = useT();
  const favorites = useFavoritesStore((s) => s.stations);
  const toggleStation = useListsStore((s) => s.toggleStation);
  const listHasStation = useListsStore((s) => s.listHasStation);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title}>{t('lists.addStationsTitle')}</Text>
            <PressableScale
              accessibilityLabel={t('player.close')}
              onPress={onClose}
              style={styles.close}
            >
              <Icon name="close" size={18} color={colors.onSurfaceVariant} />
            </PressableScale>
          </View>
          {favorites.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>{t('lists.noFavoritesTitle')}</Text>
              <Text style={styles.hint}>{t('lists.noFavoritesSubtitle')}</Text>
            </View>
          ) : (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
              {favorites.map((station) => {
                const selected = listHasStation(listId, station.stationuuid);
                return (
                  <PressableScale
                    key={station.stationuuid}
                    onPress={() => toggleStation(listId, station)}
                    style={[styles.option, selected && styles.optionActive]}
                  >
                    <Text
                      style={[styles.optionLabel, selected && styles.optionLabelActive]}
                      numberOfLines={1}
                    >
                      {station.name}
                    </Text>
                    <Icon
                      name={selected ? 'check' : 'add'}
                      size={18}
                      color={selected ? colors.primaryFixed : colors.onSurfaceVariant}
                    />
                  </PressableScale>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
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
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.white20,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    gap: 12,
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
  hint: {
    fontFamily: fonts.hanken.regular,
    fontSize: 13,
    color: colors.onSurfaceVariant,
    textAlign: 'left',
    marginBottom: 12,
  },
  scroll: {
    maxHeight: 420,
  },
  list: {
    gap: 8,
    paddingBottom: 8,
  },
  option: {
    minHeight: 48,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.surfaceContainer,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  optionActive: {
    borderColor: colors.limeBorder,
    backgroundColor: colors.surfaceContainerHigh,
  },
  optionText: {
    flex: 1,
  },
  optionLabel: {
    fontFamily: fonts.hanken.medium,
    fontSize: 15,
    color: colors.onSurface,
    flex: 1,
    textAlign: 'left',
  },
  optionLabelActive: {
    color: colors.primaryFixed,
  },
  optionMeta: {
    fontFamily: fonts.hanken.regular,
    fontSize: 12,
    color: colors.onSurfaceVariant,
    textAlign: 'left',
  },
  createBlock: {
    gap: 12,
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
  createActions: {
    flexDirection: 'row',
    gap: 8,
  },
  secondary: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: radii.pill,
    backgroundColor: colors.surfaceContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    fontFamily: fonts.hanken.semibold,
    fontSize: 15,
    color: colors.onSurface,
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
  empty: {
    paddingVertical: 12,
    gap: 6,
  },
  emptyTitle: {
    fontFamily: fonts.outfit.semibold,
    fontSize: 16,
    color: colors.onSurface,
    textAlign: 'left',
  },
});
