import type { Linter } from 'eslint';

export interface CelisEslintOptions {
  /** Directory of the workspace's tsconfig.json; pass `import.meta.dirname`. */
  tsconfigRootDir: string;
}

export declare const ignores: string[];
export declare function base(options: CelisEslintOptions): Linter.Config[];
export declare function node(options: CelisEslintOptions): Linter.Config[];
export declare function next(options: CelisEslintOptions): Linter.Config[];
export declare function reactNative(options: CelisEslintOptions): Linter.Config[];
