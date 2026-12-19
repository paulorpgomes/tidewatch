import { defineConfig } from 'vitest/config'

// Reset times are formatted in local time: pin the zone so results match everywhere.
process.env.TZ = 'America/Sao_Paulo'

export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], unstubEnvs: true }
})
