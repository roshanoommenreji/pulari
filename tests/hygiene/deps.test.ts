// Requirements 25.1, 25.2, 25.3: pinned Phaser, no other new dependency, .gitignore entries.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as PackageJson;
const dependencies = pkg.dependencies ?? {};
const devDependencies = pkg.devDependencies ?? {};

const ALLOWED_DEPENDENCIES = ['@mediapipe/tasks-vision', 'phaser'];
const ALLOWED_DEV_DEPENDENCIES = [
  '@eslint/js',
  '@types/node',
  'eslint',
  'fast-check',
  'typescript',
  'typescript-eslint',
  'vite',
  'vitest',
];

describe('dependencies', () => {
  it('pins phaser to exactly 3.90.0 in dependencies', () => {
    expect(dependencies['phaser']).toBe('3.90.0');
  });

  it('adds no dependency beyond the allowed list', () => {
    expect(Object.keys(dependencies).sort()).toEqual([...ALLOWED_DEPENDENCIES].sort());
    expect(Object.keys(devDependencies).sort()).toEqual([...ALLOWED_DEV_DEPENDENCIES].sort());
  });

  it('has no jsdom anywhere', () => {
    const all = { ...dependencies, ...devDependencies };
    expect(Object.keys(all).some((name) => name.includes('jsdom'))).toBe(false);
  });

  it('pins every dependency to an exact version', () => {
    for (const [name, range] of Object.entries({ ...dependencies, ...devDependencies })) {
      expect(range, name).toMatch(/^\d+\.\d+\.\d+$/);
    }
  });
});

describe('.gitignore', () => {
  const lines = readFileSync('.gitignore', 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  it('lists .vitest/ and fixtures/video/', () => {
    expect(lines).toContain('.vitest/');
    expect(lines).toContain('fixtures/video/');
  });

  it('does not list .kiro/ or anything under it', () => {
    expect(lines.some((line) => line.replace(/^\/+/, '').startsWith('.kiro'))).toBe(false);
  });
});
