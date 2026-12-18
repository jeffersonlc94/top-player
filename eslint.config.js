import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

// Foco em erros reais: regras dos hooks do React e problemas de TypeScript que viram bug.
export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "licenses/**", "manager/public/**", "public/**"] },
  {
    files: ["src/**/*.{ts,tsx}"],
    extends: [tseslint.configs.base],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "no-debugger": "error",
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-self-assign": "error",
      "no-constant-binary-expression": "error",
    },
  },
);
