#!/usr/bin/env node
process.env.TREE_LEARNING_BACKEND = 'codex';
await import('./serve.mjs');
