// Vitest setup file: runs before each test file, in its process.
import { inject } from 'vitest';

Object.assign(process.env, inject('serviceEnv'));
