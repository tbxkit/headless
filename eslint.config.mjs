import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Enforces the intended dependency direction: app/ -> components/{store,admin}
// -> components/shared -> components/ui -> lib/. Each layer may only import
// from itself, layers below it, and lib/ - never sideways (store <-> admin)
// or upward. app/ is exempt since it's the top of the chain and orchestrates
// everything below it.
function boundary(files, forbiddenGroups) {
  return {
    files,
    rules: {
      "no-restricted-imports": ["error", { patterns: forbiddenGroups }],
    },
  };
}

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  boundary(["components/store/**/*.{ts,tsx}"], [
    {
      group: ["@/components/admin/*", "@/components/admin/**"],
      message: "components/store must not depend on components/admin - they're sibling feature areas (see the dependency direction in the architecture notes).",
    },
  ]),
  boundary(["components/admin/**/*.{ts,tsx}"], [
    {
      group: ["@/components/store/*", "@/components/store/**"],
      message: "components/admin must not depend on components/store - they're sibling feature areas (see the dependency direction in the architecture notes).",
    },
  ]),
  boundary(["components/shared/**/*.{ts,tsx}"], [
    {
      group: [
        "@/components/store/*", "@/components/store/**",
        "@/components/admin/*", "@/components/admin/**",
      ],
      message: "components/shared sits beneath both store/ and admin/ in the dependency direction - it must not depend on either.",
    },
  ]),
  boundary(["components/ui/**/*.{ts,tsx}"], [
    {
      group: [
        "@/components/store/*", "@/components/store/**",
        "@/components/admin/*", "@/components/admin/**",
        "@/components/shared/*", "@/components/shared/**",
      ],
      message: "components/ui holds only generic primitives - it must not depend on store/, admin/, or shared/ components.",
    },
  ]),
  boundary(["lib/**/*.{ts,tsx}"], [
    {
      group: ["@/components/*", "@/components/**"],
      message: "lib/ is the foundation layer - it must not depend on components/ (see the dependency direction in the architecture notes).",
    },
  ]),
  // Re-declares eslint-config-next's default ignores (this overrides them
  // rather than appending to them).
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
