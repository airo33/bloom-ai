// Generates src/data/legalText.ts from legal/*.md so the in-app Legal
// screen never drifts from the canonical markdown source (the same
// source build-legal-html.mjs renders for the public docs/ pages).
//
// Usage: `node scripts/build-legal-text.mjs`

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const privacy = fs.readFileSync(path.join(ROOT, 'legal', 'privacy-policy.md'), 'utf8');
const terms = fs.readFileSync(path.join(ROOT, 'legal', 'terms-of-service.md'), 'utf8');

const out = `// Auto-generated from /legal/*.md by scripts/build-legal-text.mjs. Do not edit directly.

export const PRIVACY_POLICY = ${JSON.stringify(privacy)};

export const TERMS_OF_SERVICE = ${JSON.stringify(terms)};
`;

fs.writeFileSync(path.join(ROOT, 'src', 'data', 'legalText.ts'), out);
console.log('✓ wrote src/data/legalText.ts');
