export function recordDirty<T>(value: T, baseline: T): boolean {
  return JSON.stringify(value) !== JSON.stringify(baseline);
}
