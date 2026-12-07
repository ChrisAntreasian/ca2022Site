export const fakeCookies = (initial: Record<string, string> = {}) => {
  const store = new Map(Object.entries(initial));

  return {
    get: (name: string) => store.get(name),
    set: (name: string, value: string) => {
      store.set(name, value);
    },
    delete: (name: string) => {
      store.delete(name);
    },
  };
};

/** A cookies bag that already holds an unlocked editor session under `name`. */
export const unlockedCookies = (name: string, value = "valid-session") =>
  fakeCookies({ [name]: value });
