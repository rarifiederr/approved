import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['dist/**', 'out/**', 'coverage/**', '.vscode-test/**', 'node_modules/**', '*.vsix'],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: ['*.mjs', 'scripts/*.mjs'],
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      eqeqeq: 'error',
      curly: 'error',
    },
  },
  {
    files: ['**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
      },
    },
  },
  {
    // Pure modules stay free of the vscode API so they run in plain unit tests and the webview.
    files: [
      'src/naming/**/*.ts',
      'src/imageCompare/diff.ts',
      'src/imageCompare/imageTypes.ts',
      'src/imageCompare/protocol.ts',
      'src/imageCompare/webview/**/*.ts',
    ],
    rules: {
      'no-restricted-imports': ['error', { paths: ['vscode'] }],
    },
  },
  prettier,
);
