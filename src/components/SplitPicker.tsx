import { useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  parseRupees,
  sharesTotal,
  splitProblem,
  togglePerson,
  withMode,
  withShare,
  type SplitDraft,
} from '../splits';
import { formatMoney, spacing, useTheme } from '../theme';
import { ChipGridMulti, ChipRow } from './ui';

export type SplitPeople = ReadonlyArray<{ id: number; name: string }>;

const MODES = ['Equally', 'Unequally'] as const;

/** Explains a split that cannot be saved. Returns true when saving must stop. */
export function alertSplitProblem(split: SplitDraft, amountPaise: number): boolean {
  const problem = splitProblem(split, amountPaise);
  if (problem === 'over') {
    Alert.alert(
      'Check the split',
      `The shares add up to ${formatMoney(sharesTotal(split.shares))}, which is more than the ${formatMoney(amountPaise)} paid.`
    );
  } else if (problem === 'missing') {
    Alert.alert('Check the split', 'Enter an amount for everyone selected, or deselect them.');
  }
  return problem !== null;
}

/** Holds the text as typed, so "12." is not reformatted while a decimal is entered. */
function ShareInput({
  name,
  sharePaise,
  onChange,
}: {
  name: string;
  sharePaise: number;
  onChange: (sharePaise: number) => void;
}) {
  const theme = useTheme();
  const [text, setText] = useState(sharePaise > 0 ? String(sharePaise / 100) : '');

  return (
    <View style={styles.shareRow}>
      <Text style={[styles.shareName, { color: theme.text }]} numberOfLines={1}>
        {name}
      </Text>
      <Text style={{ color: theme.textMuted }}>₹</Text>
      <TextInput
        accessibilityLabel={`Amount ${name} owes`}
        value={text}
        onChangeText={(next) => {
          setText(next);
          onChange(parseRupees(next));
        }}
        keyboardType="decimal-pad"
        placeholder="0.00"
        placeholderTextColor={theme.textMuted}
        selectTextOnFocus
        style={[
          styles.shareInput,
          { color: theme.text, backgroundColor: theme.surfaceAlt, borderColor: theme.border },
        ]}
      />
    </View>
  );
}

/**
 * The "shared with" control used on every screen that can record an expense, so
 * splitting works the same way wherever a payment is entered or reviewed.
 */
export function SplitPicker({
  people,
  split,
  amountPaise,
  onChange,
}: {
  people: SplitPeople;
  split: SplitDraft;
  amountPaise: number;
  onChange: (next: SplitDraft) => void;
}) {
  const theme = useTheme();
  const { mode, shares } = split;
  const owed = sharesTotal(shares);
  const count = Object.keys(shares).length;
  const mine = Math.max(0, amountPaise - owed);
  const over = owed > amountPaise;

  const summary = (() => {
    if (count === 0) return 'Not shared — the whole amount counts as your spending.';
    if (over) {
      return `The shares add up to ${formatMoney(owed)}, ${formatMoney(owed - amountPaise)} more than the payment.`;
    }
    const totals = `They owe ${formatMoney(owed)}, your share is ${formatMoney(mine)}.`;
    return mode === 'equal' ? `Split ${count + 1} ways. ${totals}` : totals;
  })();

  return (
    <View>
      <Text style={[styles.label, { color: theme.textMuted }]}>Shared with</Text>
      {people.length === 0 ? (
        <Text style={[styles.meta, { color: theme.textMuted }]}>
          Add people in Setup → Shared payments to split a payment with them.
        </Text>
      ) : (
        <>
          <ChipGridMulti
            options={people.map((person) => person.name)}
            selected={people.filter((person) => person.id in shares).map((person) => person.name)}
            onToggle={(name) => {
              const person = people.find((entry) => entry.name === name);
              if (person) onChange(togglePerson(split, person.id, amountPaise));
            }}
          />
          {count > 0 ? (
            <ChipRow
              options={MODES}
              value={mode === 'equal' ? 'Equally' : 'Unequally'}
              onChange={(next) =>
                onChange(withMode(split, next === 'Equally' ? 'equal' : 'custom', amountPaise))
              }
            />
          ) : null}
          {mode === 'custom'
            ? people
                .filter((person) => person.id in shares)
                .map((person) => (
                  <ShareInput
                    key={person.id}
                    name={person.name}
                    sharePaise={shares[person.id]}
                    onChange={(sharePaise) => onChange(withShare(split, person.id, sharePaise))}
                  />
                ))
            : null}
          <Text style={[styles.meta, { color: over ? theme.debit : theme.textMuted }]}>
            {summary}
          </Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 0.5, marginTop: spacing.md },
  meta: { fontSize: 12, marginTop: spacing.xs, lineHeight: 17 },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  shareName: { flex: 1, fontSize: 15 },
  shareInput: {
    width: 120,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    fontSize: 16,
    textAlign: 'right',
  },
});
