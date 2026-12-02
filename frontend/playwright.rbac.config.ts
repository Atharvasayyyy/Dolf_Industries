import { defineConfig } from '@playwright/test';
export default defineConfig({testDir:'./e2e',testMatch:'rbac.spec.ts',workers:1,fullyParallel:false,timeout:60_000,expect:{timeout:12_000},retries:0,reporter:'list',outputDir:'../docs/AUDIT/e2e-rbac/results',use:{baseURL:'http://127.0.0.1:15173',headless:true,viewport:{width:1440,height:1000},screenshot:'only-on-failure',trace:'off'}});
