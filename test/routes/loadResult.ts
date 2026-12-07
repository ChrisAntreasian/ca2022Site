export const loadResult = <T>(result: T | void): Exclude<T, void> => {
  if (!result) {
    throw new Error("load() returned no data");
  }
  return result as Exclude<T, void>;
};
