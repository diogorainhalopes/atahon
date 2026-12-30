import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle, CheckSquare, PuzzlePiece, Square } from '@icons';
import { color, size, space } from '@theme';
import { Button, EmptyState, Press, Section, Text, TopBar } from '@ui';
import { TrustDialog } from '@components/TrustDialog';
import { allowAndInstall, countLeft, loadSources, restoreSources, useRestoreStore, type SourceStatus } from '@/library/sourcesFromFile';
import { plural } from '@utils/format';

interface RowProps {
  title: string;
  detail?: string;
  status?: SourceStatus;
  ticked: boolean;
  disabled: boolean;
  onToggle: () => void;
  onReview?: () => void;
}

function describe(status: SourceStatus | undefined, detail?: string): string | undefined {
  switch (status?.state) {
    case 'failed':
      return status.reason;
    case 'asking':
      return status.question.changed ? 'Signed by someone else than before' : 'Atahon cannot confirm who made it';
    default:
      return detail;
  }
}

function SourceRow({ title, detail, status, ticked, disabled, onToggle, onReview }: RowProps) {
  const text = describe(status, detail);
  const body = (
    <View style={styles.text}>
      <Text variant="strong">{title}</Text>
      {!!text && (
        <Text variant="caption" tone="muted">
          {text}
        </Text>
      )}
    </View>
  );
  if (status?.state === 'done' || status?.state === 'working') {
    const done = status.state === 'done';
    return (
      <View style={styles.row} accessible accessibilityLabel={`${title}, ${done ? 'ready' : 'working on it'}`}>
        {done ? (
          <CheckCircle size={size.icon} color={color.accent} weight="fill" />
        ) : (
          <ActivityIndicator style={styles.spinner} size="small" color={color.muted} />
        )}
        {body}
      </View>
    );
  }
  if (status?.state === 'asking') {
    return (
      <View style={styles.row}>
        {body}
        <Button compact kind="soft" label="Review" accessibilityLabel={`Review ${title}`} disabled={disabled} onPress={onReview} />
      </View>
    );
  }
  return (
    <Press
      sink={1}
      disabled={disabled}
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: ticked, disabled }}
      accessibilityLabel={text ? `${title}, ${text}` : title}
      style={styles.row}
    >
      {ticked ? <CheckSquare size={size.icon} color={color.accent} weight="fill" /> : <Square size={size.icon} color={color.muted} />}
      {body}
    </Press>
  );
}

/** The step after an import: repositories and extensions of the other device. Nothing happens before a tap. */
export default function RestoreSourcesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { device, repos, extensions, status, running } = useRestoreStore();
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [reviewing, setReviewing] = useState<string | null>(null);

  useEffect(() => {
    loadSources();
  }, []);

  const toggle = (key: string) =>
    setSkipped((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  const isChosen = (key: string) => !skipped.has(key) && (status[key] === undefined || status[key].state === 'failed');
  const chosen = {
    repos: repos.filter((repo) => isChosen(repo.url)),
    extensions: extensions.filter((ext) => isChosen(ext.pkgName)),
  };
  const row = (key: string) => ({ status: status[key], ticked: !skipped.has(key), disabled: running, onToggle: () => toggle(key) });

  const asked = extensions.find((ext) => ext.pkgName === reviewing);
  const askedStatus = asked && status[asked.pkgName];
  const request =
    asked && askedStatus?.state === 'asking'
      ? {
          extension: asked,
          signer: askedStatus.question.signer,
          question: askedStatus.question,
          previousDevice: askedStatus.question.changed ? device : undefined,
        }
      : null;

  if (repos.length + extensions.length === 0) {
    return (
      <View style={styles.screen}>
        <TopBar title="Get your sources back" />
        <EmptyState icon={PuzzlePiece} title="Nothing is missing" message="Your repositories and extensions are all here." />
      </View>
    );
  }

  const finished = countLeft({ repos, extensions, status }) === 0;

  return (
    <View style={styles.screen}>
      <TopBar title="Get your sources back" />
      <ScrollView contentContainerStyle={styles.content}>
        <Text tone="muted" style={styles.intro}>
          {device} had these, and they are not here yet. Extensions run as part of Atahon, so only add a repository if you know its address
          and trust it.
        </Text>
        {repos.length > 0 && (
          <Section title="Repositories">
            {/* The address and not the name, because a file can claim any name. */}
            {repos.map((repo) => (
              <SourceRow key={repo.url} title={repo.url} {...row(repo.url)} />
            ))}
          </Section>
        )}
        {extensions.length > 0 && (
          <Section title="Extensions" note="You get the newest version from your repositories, with the same sources turned on.">
            {extensions.map((ext) => (
              <SourceRow
                key={ext.pkgName}
                title={ext.name}
                detail={ext.sourcesOn.length > 0 ? `${plural(ext.sourcesOn.length, 'source')} on` : undefined}
                {...row(ext.pkgName)}
                onReview={() => setReviewing(ext.pkgName)}
              />
            ))}
          </Section>
        )}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg }]}>
        {finished ? (
          <Button label="Done" onPress={() => router.back()} />
        ) : (
          <Button
            label="Add and install"
            loading={running}
            disabled={chosen.repos.length + chosen.extensions.length === 0}
            onPress={() => restoreSources(chosen)}
          />
        )}
      </View>
      <TrustDialog
        request={request}
        confirmLabel="Install"
        onTrust={({ extension, question }) => {
          setReviewing(null);
          allowAndInstall(extension, question);
        }}
        onClose={() => setReviewing(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  content: { paddingBottom: space.xl },
  intro: { paddingHorizontal: space.lg, paddingTop: space.sm },
  row: {
    minHeight: size.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  text: { flex: 1, gap: 2 },
  spinner: { width: size.icon },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md },
});
