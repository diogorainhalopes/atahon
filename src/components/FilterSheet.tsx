import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ArrowDown, ArrowUp, CaretDown, CaretUp, CheckSquare, MinusSquare, Square } from 'phosphor-react-native';
import { color, space } from '@theme';
import { Button, ListRow, RowsSkeleton, Sheet, Text, TextField } from '@ui';
import type { Filter } from '@/types/extensions';

type SortState = { index: number; ascending: boolean };

const valuesOf = (filter: Filter) => (filter as Filter & { values?: string[] }).values ?? [];

function OptionsFilter({ filter, onChange }: { filter: Filter; onChange: (state: number) => void }) {
  const [open, setOpen] = useState(false);
  const values = valuesOf(filter);
  const chosen = typeof filter.state === 'number' ? filter.state : 0;
  const Caret = open ? CaretUp : CaretDown;
  return (
    <View>
      <ListRow
        title={filter.name}
        subtitle={values[chosen]}
        trailing={<Caret size={18} color={color.faint} />}
        onPress={() => setOpen(!open)}
        style={styles.row}
      />
      {open &&
        values.map((value, i) => (
          <ListRow
            key={i}
            title={value}
            dimmed={i !== chosen}
            selected={i === chosen}
            onPress={() => {
              onChange(i);
              setOpen(false);
            }}
            style={styles.option}
          />
        ))}
    </View>
  );
}

function SortFilter({ filter, onChange }: { filter: Filter; onChange: (state: SortState) => void }) {
  const state = (filter.state ?? null) as SortState | null;
  return (
    <View>
      <GroupTitle name={filter.name} />
      {valuesOf(filter).map((value, i) => {
        const active = state?.index === i;
        const Arrow = state?.ascending ? ArrowUp : ArrowDown;
        return (
          <ListRow
            key={i}
            title={value}
            dimmed={!active}
            selected={active}
            trailing={active && <Arrow size={20} color={color.accent} />}
            accessibilityLabel={active ? `${value}, ${state.ascending ? 'ascending' : 'descending'}` : value}
            onPress={() => onChange({ index: i, ascending: active ? !state.ascending : true })}
            style={styles.row}
          />
        );
      })}
    </View>
  );
}

function GroupTitle({ name }: { name: string }) {
  return (
    <Text variant="heading" accessibilityRole="header" style={styles.title}>
      {name}
    </Text>
  );
}

/** Off, include or exclude. A checkbox is the same without exclude. */
const MARKS = [
  { icon: Square, word: 'off' },
  { icon: CheckSquare, word: 'include' },
  { icon: MinusSquare, word: 'exclude' },
];

function FilterField({ filter, onChange }: { filter: Filter; onChange: (state: unknown) => void }) {
  switch (filter.type) {
    case 'header':
      return (
        <Text variant="caption" tone="muted" style={styles.note}>
          {filter.name}
        </Text>
      );
    case 'separator':
      return <View style={styles.separator} />;
    case 'text':
      return (
        <TextField
          label={filter.name}
          value={typeof filter.state === 'string' ? filter.state : ''}
          onChangeText={onChange}
          style={styles.field}
        />
      );
    case 'checkbox':
    case 'tristate': {
      const isCheckbox = filter.type === 'checkbox';
      const state = Number(filter.state ?? 0);
      const mark = MARKS[state] ?? MARKS[0];
      return (
        <ListRow
          title={filter.name}
          trailing={<mark.icon size={24} color={state ? color.accent : color.faint} weight={state ? 'fill' : 'regular'} />}
          accessibilityLabel={`${filter.name}, ${mark.word}`}
          onPress={() => onChange(isCheckbox ? !filter.state : (state + 1) % MARKS.length)}
          style={styles.row}
        />
      );
    }
    case 'select':
      return <OptionsFilter filter={filter} onChange={onChange} />;
    case 'sort':
      return <SortFilter filter={filter} onChange={onChange} />;
    case 'group': {
      const children = Array.isArray(filter.state) ? (filter.state as Filter[]) : [];
      return (
        <View>
          <GroupTitle name={filter.name} />
          {children.map((child, i) => (
            <FilterField
              key={i}
              filter={child}
              onChange={(state) => onChange(children.map((c, j) => (i === j ? { ...c, state } : c)))}
            />
          ))}
        </View>
      );
    }
    default:
      return null;
  }
}

interface FilterSheetProps {
  visible: boolean;
  onClose: () => void;
  /** What the source offers, in its default state. */
  filters: Filter[];
  /** What is on now, or empty. */
  applied: Filter[];
  isLoading?: boolean;
  /** Called with an empty list when everything is back at its default. */
  onApply: (filters: Filter[]) => void;
}

export default function FilterSheet({ visible, onClose, filters, applied, isLoading, onApply }: FilterSheetProps) {
  const [draft, setDraft] = useState(filters);

  useEffect(() => {
    if (visible) setDraft(applied.length > 0 ? applied : filters);
  }, [visible, filters, applied]);

  const apply = () => {
    onApply(JSON.stringify(draft) === JSON.stringify(filters) ? [] : draft);
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Filters"
      footer={
        <>
          <Button label="Reset" kind="soft" onPress={() => setDraft(filters)} style={styles.wide} />
          <Button label="Show results" onPress={apply} style={styles.wide} />
        </>
      }
    >
      {isLoading ? (
        <RowsSkeleton rows={4} />
      ) : filters.length === 0 ? (
        <Text tone="muted" style={styles.note}>
          This source has no filters.
        </Text>
      ) : (
        draft.map((filter, i) => (
          <FilterField
            key={i}
            filter={filter}
            onChange={(state) => setDraft((before) => before.map((f, j) => (i === j ? { ...f, state } : f)))}
          />
        ))
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 52, paddingHorizontal: space.xl },
  option: { minHeight: 48, paddingLeft: space.xxl, paddingRight: space.xl },
  title: { paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.xs },
  note: { paddingHorizontal: space.xl, paddingVertical: space.sm },
  field: { marginHorizontal: space.xl, marginVertical: space.sm },
  separator: { height: 1, marginVertical: space.md, backgroundColor: color.line },
  wide: { flex: 1 },
});
