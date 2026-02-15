Install: npm install
Build: npm run build
Dev: npm run dev -- --help
Test: npm test | npm run test:watch | npx vitest run src/config.test.ts | npx vitest run -t "test name"
Lint/format/typecheck: npm run lint | npm run lint:fix | npm run format | npm run format:check | npm run typecheck
Run built CLI: node dist/cli.js --help
Local RomM test server: cd test-romm-server && docker-compose up -d