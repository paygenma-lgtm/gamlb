#!/usr/bin/env node
// HEALTHCHECK контейнера dna-worker: код 0 — работает, 1 — нет. Только читает отметку живости.
import { evaluateHealth, healthFilePath, readHeartbeat } from '../src/dnaWorkerHealth.js';

const { ok, reason } = evaluateHealth(readHeartbeat(healthFilePath()));
console.log(reason);
process.exitCode = ok ? 0 : 1;
