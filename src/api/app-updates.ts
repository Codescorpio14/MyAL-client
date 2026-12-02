import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import packageJson from '../../package.json';

const LATEST_RELEASE_URL = 'https://github.com/Codescorpio14/MyAL-client/releases/latest';
const RELEASE_PAGE_PREFIX = 'https://github.com/Codescorpio14/MyAL-client/releases/tag/';
const LAST_CHECK_KEY = 'app-update:last-check:v1';
const LAST_ATTEMPT_KEY = 'app-update:last-attempt:v1';
const RELEASE_KEY = 'app-update:latest-release:v1';
const SNOOZE_KEY = 'app-update:snoozed-release:v1';
export const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const FAILED_CHECK_RETRY_INTERVAL_MS = 60 * 60 * 1000;
const SNOOZE_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export interface AppRelease {
  tag: string;
  version: string;
  url: string;
}

interface Version {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

interface SnoozedRelease {
  version: string;
  until: number;
}

export interface AppUpdateState {
  checking: boolean;
  latestRelease: AppRelease | null;
  promptVisible: boolean;
  lastCheckedAt: number | null;
  error: string | null;
}

const initialState: AppUpdateState = {
  checking: false,
  latestRelease: null,
  promptVisible: false,
  lastCheckedAt: null,
  error: null,
};

let state = initialState;
let inFlightCheck: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function setState(patch: Partial<AppUpdateState>) {
  state = { ...state, ...patch };
  emit();
}

function parseVersion(value: string): Version | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(value.trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ? match[4].split('.') : [],
  };
}

function compareVersions(left: Version, right: Version): number {
  for (const part of ['major', 'minor', 'patch'] as const) {
    if (left[part] !== right[part]) return left[part] > right[part] ? 1 : -1;
  }
  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    if (left.prerelease.length === right.prerelease.length) return 0;
    return left.prerelease.length === 0 ? 1 : -1;
  }
  const count = Math.max(left.prerelease.length, right.prerelease.length);
  for (let index = 0; index < count; index += 1) {
    const leftPart = left.prerelease[index];
    const rightPart = right.prerelease[index];
    if (leftPart === undefined || rightPart === undefined) {
      return leftPart === rightPart ? 0 : leftPart === undefined ? -1 : 1;
    }
    if (leftPart === rightPart) continue;
    const leftNumeric = /^\d+$/.test(leftPart);
    const rightNumeric = /^\d+$/.test(rightPart);
    if (leftNumeric && rightNumeric) {
      return Number(leftPart) > Number(rightPart) ? 1 : -1;
    }
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    return leftPart > rightPart ? 1 : -1;
  }
  return 0;
}

function releaseFromUrl(url: string): AppRelease | null {
  if (!url.startsWith(RELEASE_PAGE_PREFIX)) return null;
  const encodedTag = url.slice(RELEASE_PAGE_PREFIX.length).split(/[/?#]/, 1)[0];
  if (!encodedTag) return null;
  let tag: string;
  try {
    tag = decodeURIComponent(encodedTag);
  } catch {
    return null;
  }
  const version = tag.replace(/^v/i, '');
  if (!parseVersion(version)) return null;
  return { tag, version, url: `${RELEASE_PAGE_PREFIX}${encodeURIComponent(tag)}` };
}

function isNewerThanCurrent(release: AppRelease): boolean {
  const currentVersion = parseVersion(packageJson.version);
  const latestVersion = parseVersion(release.version);
  if (!currentVersion || !latestVersion) {
    throw new Error('The app or GitHub release version is not a valid semantic version.');
  }
  return compareVersions(latestVersion, currentVersion) > 0;
}

function readSnooze(value: string | null): SnoozedRelease | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'version' in parsed &&
      'until' in parsed &&
      typeof parsed.version === 'string' &&
      typeof parsed.until === 'number'
    ) {
      return { version: parsed.version, until: parsed.until };
    }
  } catch {
    console.warn('Ignoring invalid saved app-update reminder.');
  }
  return null;
}

function readSavedRelease(value: string | null): AppRelease | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'url' in parsed &&
      typeof parsed.url === 'string'
    ) {
      return releaseFromUrl(parsed.url);
    }
  } catch {
    console.warn('Ignoring invalid saved app-update release.');
  }
  return null;
}

async function fetchLatestRelease(): Promise<AppRelease> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(LATEST_RELEASE_URL, {
      method: 'HEAD',
      headers: { Accept: 'text/html' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`GitHub returned HTTP ${response.status}.`);
    }
    const release = releaseFromUrl(response.url);
    if (!release) {
      throw new Error('GitHub did not redirect to a valid release tag.');
    }
    return release;
  } finally {
    clearTimeout(timeout);
  }
}

export async function checkForAppUpdate(force = false): Promise<void> {
  if (inFlightCheck) return inFlightCheck;

  inFlightCheck = (async () => {
    setState({ checking: true, error: null });
    try {
      const entries = await AsyncStorage.multiGet([
        LAST_CHECK_KEY,
        LAST_ATTEMPT_KEY,
        RELEASE_KEY,
        SNOOZE_KEY,
      ]);
      const values = new Map(entries);
      const lastCheckedAt = Number(values.get(LAST_CHECK_KEY));
      const checkedAt = Number.isFinite(lastCheckedAt) && lastCheckedAt > 0 ? lastCheckedAt : null;
      const lastAttempt = Number(values.get(LAST_ATTEMPT_KEY));
      const attemptedAt = Number.isFinite(lastAttempt) && lastAttempt > 0 ? lastAttempt : null;
      const snooze = readSnooze(values.get(SNOOZE_KEY) ?? null);
      const savedRelease = readSavedRelease(values.get(RELEASE_KEY) ?? null);
      const savedIsNewer = savedRelease ? isNewerThanCurrent(savedRelease) : false;
      const savedIsSnoozed =
        savedRelease !== null &&
        snooze?.version === savedRelease.version &&
        snooze.until > Date.now();

      setState({
        lastCheckedAt: checkedAt,
        latestRelease: savedIsNewer ? savedRelease : null,
        promptVisible: savedIsNewer && !savedIsSnoozed,
      });

      const hasRecentSuccessfulCheck =
        checkedAt !== null && Date.now() - checkedAt < UPDATE_CHECK_INTERVAL_MS;
      const hasRecentFailedAttempt =
        attemptedAt !== null &&
        (checkedAt === null || attemptedAt > checkedAt) &&
        Date.now() - attemptedAt < FAILED_CHECK_RETRY_INTERVAL_MS;
      if (hasRecentFailedAttempt && !force) {
        setState({
          error: 'The previous update check did not complete. Try again or wait for the next automatic check.',
        });
      }
      if (!force && (hasRecentSuccessfulCheck || hasRecentFailedAttempt)) {
        setState({ checking: false });
        return;
      }

      await AsyncStorage.setItem(LAST_ATTEMPT_KEY, String(Date.now()));

      const release = await fetchLatestRelease();
      const isNewer = isNewerThanCurrent(release);
      const isSnoozed =
        snooze?.version === release.version && snooze.until > Date.now();
      const checkedNow = Date.now();
      await AsyncStorage.setItem(LAST_CHECK_KEY, String(checkedNow));

      if (isNewer) {
        await AsyncStorage.setItem(RELEASE_KEY, JSON.stringify(release));
      } else {
        await AsyncStorage.removeItem(RELEASE_KEY);
      }

      setState({
        checking: false,
        lastCheckedAt: checkedNow,
        latestRelease: isNewer ? release : null,
        promptVisible: isNewer && !isSnoozed,
        error: null,
      });
    } catch (error) {
      console.warn('Unable to check GitHub for app updates.', error);
      setState({
        checking: false,
        error: 'Could not check for updates. Check your connection and try again.',
      });
    }
  })();

  try {
    await inFlightCheck;
  } finally {
    inFlightCheck = null;
  }
}

export async function snoozeAppUpdate(version: string): Promise<void> {
  const snooze: SnoozedRelease = {
    version,
    until: Date.now() + SNOOZE_DURATION_MS,
  };
  setState({ promptVisible: false });
  try {
    await AsyncStorage.setItem(SNOOZE_KEY, JSON.stringify(snooze));
  } catch (error) {
    console.warn('Unable to save the app-update reminder preference.', error);
    throw error;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppUpdate(): AppUpdateState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
