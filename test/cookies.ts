/** The browser's cookies, as seen by the mocked `next/headers` (see setup.ts). */
export const cookieJar = new Map<string, string>();

export const cookieStore = {
  get: (name: string) => {
    const value = cookieJar.get(name);
    return value === undefined ? undefined : { name, value };
  },
  set: (name: string, value: string) => void cookieJar.set(name, value),
  delete: (name: string) => void cookieJar.delete(name),
};
