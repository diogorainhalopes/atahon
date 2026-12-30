import { requireNativeModule } from 'expo-modules-core';
import type {
  SourceInfo,
  SManga,
  SChapter,
  Page,
  MangasPage,
  FilterList,
  KnownChapter,
  KnownManga,
} from '../../../src/types/extensions';

import { bridgeErrorMessage } from '../../../src/utils/bridgeError';

// The native Kotlin module — loaded from the Android classloader
let NativeExtensionBridge: ExtensionBridgeNativeModule | null = null;

try {
  NativeExtensionBridge = requireNativeModule('ExtensionBridge');
} catch {
  console.warn('[ExtensionBridge] Native module not available — using stub');
}

export interface InstalledExtensionInfo {
  pkgName: string;
  name: string;
  versionName: string;
  versionCode: number;
  lang: string;
  isNsfw: boolean;
  /** Empty while `trusted` is false. */
  sources: SourceInfo[];
  /** SHA-256 of the certificate that signed it. */
  signer: string;
  /** None of its code runs until the user trusts its signer. */
  trusted: boolean;
}

export interface TrustedSigner {
  signer: string;
  name: string;
}

/** The extension, or who the user has to agree to before it can be installed. */
export type InstallResult = InstalledExtensionInfo | { untrustedSigner: string };

/** A page on this device. The size is as shown, and missing when it could not be read. */
export interface PageFile {
  uri: string;
  width?: number;
  height?: number;
}

export interface ExtensionBridgeNativeModule {
  getInstalledExtensions(): Promise<InstalledExtensionInfo[]>;
  getInstalledSources(): Promise<SourceInfo[]>;
  installExtension(
    apkUrl: string,
    pkgName: string,
    versionCode: number,
    publishedKey: string | null,
    expectedSigner: string | null,
  ): Promise<InstallResult>;
  getTrustedSigners(): Promise<TrustedSigner[]>;
  trustSigner(signer: string, name: string): Promise<void>;
  revokeSigner(signer: string): Promise<void>;
  uninstallExtension(pkgName: string): Promise<void>;
  callSource(sourceId: string, method: string, params: Record<string, unknown>): Promise<string>;
  startDownloadService(totalCount: number): Promise<void>;
  updateDownloadNotification(completed: number, total: number, chapterName: string): Promise<void>;
  stopDownloadService(): Promise<void>;
  notifyNewChapters(title: string, lines: string[]): Promise<void>;
  getImageSizes(files: string[]): Promise<([number, number] | null)[]>;
  saveFile(file: string, name: string, mimeType: string): Promise<boolean>;
  getCpuTypes(): string[];
}

/** Expo cannot pass `null` inside an object to Kotlin, so unknown fields are left out. */
function known(value: KnownManga | KnownChapter): Record<string, unknown> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v != null));
}

// High-level typed wrapper
class ExtensionBridgeAPI {
  private native(): ExtensionBridgeNativeModule {
    if (!NativeExtensionBridge) {
      throw new Error('ExtensionBridge native module is not available');
    }
    return NativeExtensionBridge;
  }

  /** Loads them the first time. Calls to a source wait for that by themselves. */
  async getInstalledExtensions(): Promise<InstalledExtensionInfo[]> {
    return this.native().getInstalledExtensions();
  }

  async getInstalledSources(): Promise<SourceInfo[]> {
    return this.native().getInstalledSources();
  }

  /**
   * Fails if the APK is not the package and version that the repository listed, or if it is signed
   * with another key than `publishedKey` or the installed version. With `expectedSigner`, a trusted
   * signer who is someone else is not enough either, and is returned as `untrustedSigner`.
   */
  async installExtension(
    apkUrl: string,
    pkgName: string,
    versionCode: number,
    publishedKey?: string,
    expectedSigner?: string,
  ): Promise<InstallResult> {
    try {
      return await this.native().installExtension(apkUrl, pkgName, versionCode, publishedKey ?? null, expectedSigner ?? null);
    } catch (e) {
      throw new Error(bridgeErrorMessage(e));
    }
  }

  async getTrustedSigners(): Promise<TrustedSigner[]> {
    return this.native().getTrustedSigners();
  }

  /** Turns on the extensions with this signer that are already installed. */
  async trustSigner(signer: string, name: string): Promise<void> {
    return this.native().trustSigner(signer, name);
  }

  /** Turns off every extension with this signer. */
  async revokeSigner(signer: string): Promise<void> {
    return this.native().revokeSigner(signer);
  }

  async uninstallExtension(pkgName: string): Promise<void> {
    return this.native().uninstallExtension(pkgName);
  }

  private async call<T>(sourceId: string, method: string, params: Record<string, unknown> = {}): Promise<T> {
    try {
      return JSON.parse(await this.native().callSource(sourceId, method, params)) as T;
    } catch (e) {
      throw new Error(bridgeErrorMessage(e));
    }
  }

  async getPopularManga(sourceId: string, page: number): Promise<MangasPage> {
    return this.call(sourceId, 'getPopularManga', { page });
  }

  async getLatestUpdates(sourceId: string, page: number): Promise<MangasPage> {
    return this.call(sourceId, 'getLatestUpdates', { page });
  }

  async searchManga(
    sourceId: string,
    page: number,
    query: string,
    filters: FilterList,
  ): Promise<MangasPage> {
    return this.call(sourceId, 'searchManga', { page, query, filters });
  }

  async getFilters(sourceId: string): Promise<FilterList> {
    return { filters: await this.call(sourceId, 'getFilters') };
  }

  async getMangaDetails(sourceId: string, manga: KnownManga): Promise<SManga> {
    return this.call(sourceId, 'getMangaDetails', { manga: known(manga) });
  }

  async getChapterList(sourceId: string, manga: KnownManga): Promise<SChapter[]> {
    return this.call(sourceId, 'getChapterList', { manga: known(manga) });
  }

  async getPageList(sourceId: string, chapter: KnownChapter): Promise<Page[]> {
    return this.call(sourceId, 'getPageList', { chapter: known(chapter) });
  }

  async getImageUrl(sourceId: string, pageIndex: number, pageUrl: string): Promise<string> {
    const { imageUrl } = await this.call<{ imageUrl: string }>(sourceId, 'getImageUrl', { pageIndex, pageUrl });
    return imageUrl;
  }

  /**
   * Downloads a page the way its source wants and returns the local file.
   * Pass `refresh` to skip a cached copy that failed to display.
   */
  async getPageImage(
    sourceId: string,
    page: { index: number; url?: string; imageUrl: string },
    refresh = false,
  ): Promise<PageFile> {
    return this.call(sourceId, 'getPageImage', {
      pageIndex: page.index,
      pageUrl: page.url,
      imageUrl: page.imageUrl,
      refresh,
    });
  }

  /** Width and height of images on this device, in the same order. Null when one could not be read. */
  async getImageSizes(files: string[]): Promise<([number, number] | null)[]> {
    return this.native().getImageSizes(files);
  }

  async downloadPage(
    sourceId: string,
    page: { index: number; url?: string; imageUrl: string },
    destPath: string,
    quality?: number,
    maxWidth?: number,
  ): Promise<void> {
    await this.call(sourceId, 'downloadPage', {
      pageIndex: page.index,
      pageUrl: page.url,
      imageUrl: page.imageUrl,
      destPath,
      quality,
      maxWidth,
    });
  }

  async startDownloadService(totalCount: number): Promise<void> {
    try {
      await this.native().startDownloadService(totalCount);
    } catch (e) {
      console.warn('[ExtensionBridge] startDownloadService failed:', e);
    }
  }

  async updateDownloadNotification(completed: number, total: number, chapterName: string): Promise<void> {
    try {
      await this.native().updateDownloadNotification(completed, total, chapterName);
    } catch (e) {
      console.warn('[ExtensionBridge] updateDownloadNotification failed:', e);
    }
  }

  async stopDownloadService(): Promise<void> {
    try {
      await this.native().stopDownloadService();
    } catch (e) {
      console.warn('[ExtensionBridge] stopDownloadService failed:', e);
    }
  }

  /** Lets the user choose where to save a copy of a `file://` address. False when they did not. */
  async saveFile(file: string, name: string, mimeType: string): Promise<boolean> {
    return this.native().saveFile(file, name, mimeType);
  }

  /** What this phone can run, best first, such as `arm64-v8a`. */
  getCpuTypes(): string[] {
    return this.native().getCpuTypes();
  }

  /** Opens the Updates screen when tapped. */
  async notifyNewChapters(title: string, lines: string[]): Promise<void> {
    return this.native().notifyNewChapters(title, lines);
  }
}

export const ExtensionBridge = new ExtensionBridgeAPI();
export default ExtensionBridge;
