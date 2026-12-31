import next from 'eslint-config-next/core-web-vitals'
import ts from 'eslint-config-next/typescript'
const config = [...next, ...ts, { ignores: ['.next/**', 'node_modules/**', 'work/**', 'test-results/**', 'playwright-report/**', 'next-env.d.ts', 'demo/**', 'engine/test/**', 'engine/tools/**'] }]
export default config
