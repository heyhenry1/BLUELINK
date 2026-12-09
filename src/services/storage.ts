export const STORAGE_PREFIX = 'studiophone_r32_clean:';
export const storageKey = (name: string) => STORAGE_PREFIX + name;
export const ownsStorageKey = (key: string) => key.startsWith(STORAGE_PREFIX);
