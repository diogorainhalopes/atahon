import { File, Paths } from 'expo-file-system';
import ExtensionBridge from 'extension-bridge';
import { create } from 'zustand';
import { getAllRepos, toggleRepo } from '@db/queries/repos';
import { addRepoByAddress, extensionKeys } from '@queries/extensions';
import { useSourceStore } from '@stores/sourceStore';
import { Logger } from '@utils/logger';
import { queryClient } from '@utils/queryClient';
import { fetchRepoIndex, normalizeRepoUrl, repoFolder, type AvailableExtension } from '@utils/repoIndex';
import { compareSigner } from '@utils/signer';
import { decodeLibrary, type FileExtension, type FileRepo, type LibraryFile } from '@/transfer/format';

export interface MissingSources {
  repos: FileRepo[];
  extensions: FileExtension[];
}

/** What the user has to decide before an extension is installed. */
interface Question {
  offer: Offer;
  signer: string;
  /** Someone else signed the one on the other device. */
  changed: boolean;
}

type Offer = AvailableExtension & { repoName: string };

export type SourceStatus =
  | { state: 'working' }
  | { state: 'done' }
  | { state: 'failed'; reason: string }
  | { state: 'asking'; question: Question };

interface RestoreState extends MissingSources {
  device: string;
  /** By address for a repository, by package name for an extension. */
  status: Record<string, SourceStatus>;
  running: boolean;
}

/** Outside the screen, so leaving it does not stop the work or allow a second round beside it. */
export const useRestoreStore = create<RestoreState>()(() => ({
  device: '',
  repos: [],
  extensions: [],
  status: {},
  running: false,
}));

const setStatus = (key: string, status: SourceStatus) =>
  useRestoreStore.setState((s) => ({ status: { ...s.status, [key]: status } }));

const reasonOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

/** How many are not here yet. */
export const countLeft = ({ repos, extensions, status }: Pick<RestoreState, 'repos' | 'extensions' | 'status'>) =>
  [...repos.map((r) => r.url), ...extensions.map((e) => e.pkgName)].filter((key) => status[key]?.state !== 'done').length;

/** The same for every way to write the address of one repository. */
function repoKey(url: string): string {
  try {
    return repoFolder(normalizeRepoUrl(url));
  } catch {
    return url;
  }
}

/** What a file lists and this device does not have. Loads nothing from the internet. */
export async function missingSources(file: MissingSources): Promise<MissingSources> {
  const [repos, installed] = await Promise.all([getAllRepos(), ExtensionBridge.getInstalledExtensions()]);
  const added = new Set(repos.map((repo) => repoKey(repo.url)));
  const have = new Set(installed.map((ext) => ext.pkgName));
  return {
    repos: file.repos.filter((repo) => !added.has(repoKey(repo.url))),
    extensions: file.extensions.filter((ext) => !have.has(ext.pkgName)),
  };
}

// ─── The list, kept until nothing is missing ──────────────────────────────────

const savedList = () => new File(Paths.document, 'library-sources.json');

/** Remembers what a file lists, so the user can come back to it later. */
export async function rememberSources(file: LibraryFile): Promise<void> {
  try {
    const saved = savedList();
    if (saved.exists) saved.delete();
    saved.create();
    saved.write(JSON.stringify({ ...file, manga: [], buckets: [] }));
  } catch (e) {
    // It can still be done now, only not later.
    Logger.error('Sources', 'Saving the list failed:', e);
  }
  await show(file);
}

/** Reads the remembered list again, without what is here by now. */
export async function loadSources(): Promise<void> {
  const saved = savedList();
  if (!saved.exists) return;
  try {
    await show(decodeLibrary(await saved.text()));
  } catch (e) {
    Logger.error('Sources', 'Reading the list failed:', e);
  }
}

async function show(file: LibraryFile): Promise<void> {
  const missing = await missingSources(file);
  if (useRestoreStore.getState().running) return;
  useRestoreStore.setState({ ...missing, device: file.device, status: {} });
  forgetIfDone();
}

function forgetIfDone(): void {
  if (countLeft(useRestoreStore.getState()) > 0) return;
  const saved = savedList();
  if (saved.exists) saved.delete();
}

// ─── Adding and installing ────────────────────────────────────────────────────

async function addRepos(repos: FileRepo[]): Promise<void> {
  for (const { url, enabled } of repos) {
    setStatus(url, { state: 'working' });
    try {
      const repo = await addRepoByAddress(queryClient, url);
      if (!enabled) await toggleRepo(repo.id, false);
      setStatus(url, { state: 'done' });
    } catch (e) {
      Logger.error('Sources', 'Adding a repository failed:', e);
      setStatus(url, { state: 'failed', reason: reasonOf(e) });
    }
  }
}

/** Everything that can be installed now, and the names of repositories that did not answer. */
async function loadOffers(): Promise<{ offers: Offer[]; silent: string[] }> {
  // One that was off on the other device still had extensions installed from it.
  const offThere = new Set(useRestoreStore.getState().repos.filter((r) => !r.enabled).map((r) => repoKey(r.url)));
  const repos = (await getAllRepos()).filter((repo) => repo.enabled || offThere.has(repoKey(repo.url)));
  const indexes = await Promise.allSettled(
    repos.map((repo) => queryClient.fetchQuery({ queryKey: extensionKeys.index(repo.url), queryFn: () => fetchRepoIndex(repo.url) })),
  );
  return {
    offers: indexes.flatMap((index, i) =>
      index.status === 'fulfilled' ? index.value.extensions.map((ext) => ({ ...ext, repoName: repos[i].name })) : [],
    ),
    silent: repos.filter((_, i) => indexes[i].status === 'rejected').map((repo) => repo.name),
  };
}

/** Installs from `offer` if `expected` signed it. Anyone else is a question for the user. */
async function install(wanted: FileExtension, offer: Offer, expected: string): Promise<void> {
  const { pkgName } = wanted;
  setStatus(pkgName, { state: 'working' });
  try {
    const download = () =>
      ExtensionBridge.installExtension(offer.apkUrl, pkgName, offer.versionCode, offer.signingKey, expected);
    let result = await download();
    // Adding a repository was the decision to trust it, unless the signer is not the one from before.
    if (
      'untrustedSigner' in result &&
      result.untrustedSigner === expected &&
      compareSigner(result.untrustedSigner, offer.signingKey) === 'same'
    ) {
      await ExtensionBridge.trustSigner(result.untrustedSigner, offer.repoName);
      result = await download();
    }
    if ('untrustedSigner' in result) {
      const signer = result.untrustedSigner;
      setStatus(pkgName, { state: 'asking', question: { offer, signer, changed: signer !== wanted.signer } });
      return;
    }
    const here = new Set(result.sources.map((source) => source.id));
    useSourceStore.getState().enableAll(wanted.sourcesOn.filter((id) => here.has(id)));
    setStatus(pkgName, { state: 'done' });
  } catch (e) {
    Logger.error('Sources', `Installing ${pkgName} failed:`, e);
    setStatus(pkgName, { state: 'failed', reason: reasonOf(e) });
  }
}

async function installAll(extensions: FileExtension[]): Promise<void> {
  if (extensions.length === 0) return;
  for (const { pkgName } of extensions) setStatus(pkgName, { state: 'working' });
  const { offers, silent } = await loadOffers();
  for (const wanted of extensions) {
    const offered = offers.filter((offer) => offer.pkgName === wanted.pkgName);
    const offer = offered.find((o) => compareSigner(wanted.signer, o.signingKey) === 'same') ?? offered[0];
    if (offer) {
      await install(wanted, offer, wanted.signer);
    } else {
      const reason = silent.length > 0 ? `Could not load ${silent.join(', ')}. Try again.` : 'None of your repositories has it.';
      setStatus(wanted.pkgName, { state: 'failed', reason });
    }
  }
}

async function run(work: () => Promise<void>): Promise<void> {
  if (useRestoreStore.getState().running) return;
  useRestoreStore.setState({ running: true });
  try {
    await work();
  } catch (e) {
    Logger.error('Sources', 'Getting sources back failed:', e);
    const { status } = useRestoreStore.getState();
    for (const key in status) if (status[key].state === 'working') setStatus(key, { state: 'failed', reason: reasonOf(e) });
  } finally {
    useRestoreStore.setState({ running: false });
    forgetIfDone();
    await queryClient.invalidateQueries({ queryKey: extensionKeys.all });
  }
}

/** Only for what the user ticked. One that fails does not stop the others. */
export const restoreSources = (chosen: MissingSources) =>
  run(async () => {
    await addRepos(chosen.repos);
    await installAll(chosen.extensions);
  });

/** The user said yes to this signer, and to no other: a download by someone else asks again. */
export const allowAndInstall = (wanted: FileExtension, { offer, signer }: Question) =>
  run(async () => {
    setStatus(wanted.pkgName, { state: 'working' });
    const vouched = compareSigner(signer, offer.signingKey) === 'same';
    await ExtensionBridge.trustSigner(signer, vouched ? offer.repoName : wanted.name);
    await install(wanted, offer, signer);
  });
