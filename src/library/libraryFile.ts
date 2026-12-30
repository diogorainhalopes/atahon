import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';
import ExtensionBridge from 'extension-bridge';
import { importLibrary, readLibrary, readRepos } from '@db/queries/transfer';
import { deleteMangaDownloads } from '@queries/downloads';
import { useSourceStore } from '@stores/sourceStore';
import { Logger } from '@utils/logger';
import { queryClient } from '@utils/queryClient';
import { decodeLibrary, FILE_VERSION, type FileManga, type LibraryFile } from '@/transfer/format';
import { isKept, planImport, type ImportMode, type ImportSummary, type LocalManga } from '@/transfer/plan';

/** The library as it was before the last replace. */
const savedCopy = () => new File(Paths.document, 'library-before-replace.json');
const unfinishedCopy = () => new File(Paths.document, 'library-before-replace.new.json');

const toFile = ({ id: _id, chapters, ...manga }: LocalManga): FileManga => ({
  ...manga,
  chapters: chapters.map(({ id: _chapterId, downloaded: _downloaded, ...chapter }) => chapter),
});

async function currentLibrary(): Promise<LibraryFile> {
  const installed = await ExtensionBridge.getInstalledExtensions();
  const sourcesOn = new Set(useSourceStore.getState().enabledSourceIds);
  const { manga, buckets } = readLibrary();
  return {
    app: 'atahon',
    version: FILE_VERSION,
    device: Constants.deviceName ?? 'Android',
    exportedAt: Math.floor(Date.now() / 1000),
    manga: manga.filter(isKept).map(toFile),
    buckets,
    repos: readRepos(),
    extensions: installed.map((ext) => ({
      pkgName: ext.pkgName,
      name: ext.name,
      versionName: ext.versionName,
      signer: ext.signer,
      sourcesOn: ext.sources.map((source) => source.id).filter((id) => sourcesOn.has(id)),
    })),
  };
}

function write(file: File, library: LibraryFile): void {
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify(library));
}

const FILE_TYPE = 'application/json';

async function exportFile(): Promise<File> {
  const now = new Date();
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const file = new File(Paths.cache, `atahon-library-${day}.json`);
  write(file, await currentLibrary());
  return file;
}

/** Lets the user choose a place on the device for the file. False when they did not. */
export async function saveLibrary(): Promise<boolean> {
  const file = await exportFile();
  try {
    return await ExtensionBridge.saveFile(file.uri, file.name, FILE_TYPE);
  } catch (e) {
    Logger.error('LibraryFile', 'Saving failed:', e);
    throw new Error('The file could not be saved there. Check that there is free space, or choose another folder.');
  }
}

/** Android's share menu has only other apps in it, so it is no way to save the file here. */
export async function sendLibrary(): Promise<void> {
  await shareAsync((await exportFile()).uri, { mimeType: FILE_TYPE, dialogTitle: 'Send your library' });
}

/** Asks for a file and reads it. Null when nothing was chosen. */
export async function pickLibrary(): Promise<LibraryFile | null> {
  let picked: File | File[];
  try {
    // Any type, because apps that pass files on do not always keep it.
    picked = await File.pickFileAsync(undefined, '*/*');
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_PICKER_CANCELLED') return null;
    throw e;
  }
  return decodeLibrary(await (Array.isArray(picked) ? picked[0] : picked).text());
}

export function previewImport(file: LibraryFile): Record<'add' | 'replace', ImportSummary> {
  const local = readLibrary();
  return { add: planImport(local, file, 'add').summary, replace: planImport(local, file, 'replace').summary };
}

function importOrExplain(file: LibraryFile, mode: ImportMode) {
  try {
    return importLibrary(file, mode);
  } catch (e) {
    Logger.error('LibraryFile', 'Importing failed:', e);
    throw new Error('The import did not work, so nothing was changed. Check that there is free space and try again.');
  }
}

/** Imports the file. Anything but adding first saves a copy of the library, and stops if it cannot. */
export async function runImport(file: LibraryFile, mode: ImportMode): Promise<ImportSummary> {
  const copy = mode === 'add' ? null : unfinishedCopy();
  if (copy) {
    try {
      write(copy, await currentLibrary());
    } catch (e) {
      Logger.error('LibraryFile', 'Saving a copy failed:', e);
      throw new Error('Atahon could not save a copy of your library first, so nothing was changed. Check that there is free space.');
    }
  }

  // The older copy goes only when the import worked: until then it is the one to go back to.
  const { removeManga, summary } = importOrExplain(file, mode);
  if (copy) {
    const saved = savedCopy();
    if (saved.exists) saved.delete();
    copy.move(saved);
  }

  // All at once, so none of their downloads goes on while another is deleted.
  const deleted = await Promise.allSettled(removeManga.map((id) => deleteMangaDownloads(id)));
  for (const result of deleted) {
    if (result.status === 'rejected') Logger.error('LibraryFile', 'Deleting downloads failed:', result.reason);
  }
  await queryClient.invalidateQueries();
  return summary;
}

/** When the copy that Undo goes back to was made. Null if there is none. */
export function savedCopyDate(): number | null {
  const saved = savedCopy();
  return saved.exists && saved.modificationTime !== null ? Math.floor(saved.modificationTime / 1000) : null;
}

export async function undoReplace(): Promise<ImportSummary> {
  return runImport(decodeLibrary(await savedCopy().text()), 'undo');
}
