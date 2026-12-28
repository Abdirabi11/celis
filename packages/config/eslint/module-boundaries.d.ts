import type { ESLint, Linter, Rule } from 'eslint';

export declare const moduleBoundariesRule: Rule.RuleModule;
export declare const celisPlugin: ESLint.Plugin;
export declare function moduleBoundaries(options: {
  /** Absolute path of the feature-modules directory, e.g. `<api>/src/modules`. */
  modulesDir: string;
  files?: string[];
}): Linter.Config;
