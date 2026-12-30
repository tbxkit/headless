import { beforeEach, vi } from "vitest";

import { cookieJar, cookieStore } from "./cookies";

vi.mock("next/headers", () => ({
  cookies: async () => cookieStore,
  headers: async () => new Headers(),
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

beforeEach(() => {
  cookieJar.clear();
});
