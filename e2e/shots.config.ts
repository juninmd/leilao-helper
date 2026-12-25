import base from '../playwright.config';

/** README screenshots only (`pnpm screenshots`); the file name keeps them out of `pnpm test:e2e`. */
export default { ...base, testDir: '.', testMatch: 'readme.shots.ts' };
