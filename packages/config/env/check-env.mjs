import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { ENV_CONTRACT, ENV_POLICY, VALID_RUNTIMES } from './contract.mjs'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(currentDir, '../../..')

const REQUIRED_RUNTIMES = ['convex', 'site', 'dashboard', 'infra', 'release-job']
const CLIENT_ONLY_RUNTIMES = new Set(['dashboard'])
const VALID_VISIBILITIES = new Set(['public', 'secret'])
const PUBLIC_PREFIXES = ['VITE_', 'PUBLIC_']
const SECRET_SUFFIXES = ['_SECRET', '_API_KEY', '_TOKEN', '_PRIVATE_KEY', '_DEPLOY_KEY']
const FORBIDDEN_PREFIXES = ['UPLOADTHING_', 'NEON_', 'NEXT_PUBLIC_']
const FORBIDDEN_NAMES = new Set(['DATABASE_URL', 'UPLOADTHING_TOKEN', 'UPLOADTHING_SECRET'])

const errors = []

if (ENV_POLICY.allowCommittedSecretEnvFiles !== false) {
  errors.push('ENV_POLICY.allowCommittedSecretEnvFiles must be false.')
}

const runtimeSet = new Set(VALID_RUNTIMES)
for (const runtime of REQUIRED_RUNTIMES) {
  if (!runtimeSet.has(runtime)) {
    errors.push(`Missing required runtime in VALID_RUNTIMES: ${runtime}`)
  }
}

if (!Array.isArray(ENV_CONTRACT) || ENV_CONTRACT.length === 0) {
  errors.push('ENV_CONTRACT must be a non-empty array.')
}

const seenNames = new Set()
const secretNames = new Set()

for (const [index, entry] of ENV_CONTRACT.entries()) {
  const label =
    typeof entry?.name === 'string' && entry.name.length > 0 ? entry.name : `#${index}`

  if (typeof entry?.name !== 'string' || !/^[A-Z][A-Z0-9_]*$/.test(entry.name)) {
    errors.push(`${label}: name must be UPPER_SNAKE_CASE.`)
  } else if (seenNames.has(entry.name)) {
    errors.push(`${label}: duplicate variable in ENV_CONTRACT.`)
  } else {
    seenNames.add(entry.name)
  }

  if (typeof entry?.name === 'string') {
    if (
      FORBIDDEN_NAMES.has(entry.name) ||
      FORBIDDEN_PREFIXES.some((prefix) => entry.name.startsWith(prefix))
    ) {
      errors.push(
        `${label}: forbidden legacy variable (zero UploadThing, zero Drizzle/Neon, zero NEXT_PUBLIC_*).`
      )
    }
  }

  if (!Array.isArray(entry?.runtimes) || entry.runtimes.length === 0) {
    errors.push(`${label}: runtimes must be a non-empty array.`)
  } else {
    const seenEntryRuntimes = new Set()
    for (const runtime of entry.runtimes) {
      if (!runtimeSet.has(runtime)) {
        errors.push(`${label}: unknown runtime "${runtime}".`)
      }
      if (seenEntryRuntimes.has(runtime)) {
        errors.push(`${label}: duplicate runtime "${runtime}".`)
      }
      seenEntryRuntimes.add(runtime)
    }
  }

  if (!VALID_VISIBILITIES.has(entry?.visibility)) {
    errors.push(`${label}: visibility must be "public" or "secret".`)
  } else if (entry.visibility === 'secret' && typeof entry.name === 'string') {
    secretNames.add(entry.name)
  }

  if (typeof entry?.required !== 'boolean') {
    errors.push(`${label}: required must be boolean.`)
  }

  if (typeof entry?.storage !== 'string' || entry.storage.trim().length === 0) {
    errors.push(`${label}: storage is required.`)
  }

  if (typeof entry?.description !== 'string' || entry.description.trim().length === 0) {
    errors.push(`${label}: description is required.`)
  }

  if (entry?.allowedValues !== undefined) {
    if (
      !Array.isArray(entry.allowedValues) ||
      entry.allowedValues.length === 0 ||
      entry.allowedValues.some((v) => typeof v !== 'string' || v.length === 0)
    ) {
      errors.push(`${label}: allowedValues must be a non-empty array of strings.`)
    }
  }

  if (typeof entry?.name === 'string') {
    const hasPublicPrefix = PUBLIC_PREFIXES.some((prefix) =>
      entry.name.startsWith(prefix)
    )
    if (hasPublicPrefix && entry.visibility !== 'public') {
      errors.push(`${label}: public browser prefix cannot be classified as "secret".`)
    }

    const hasSecretSuffix = SECRET_SUFFIXES.some((suffix) =>
      entry.name.endsWith(suffix)
    )
    if (hasSecretSuffix && entry.visibility !== 'secret') {
      errors.push(`${label}: credential suffix must be classified as "secret".`)
    }

    if (entry.visibility === 'secret') {
      const exposedToClient = (entry.runtimes ?? []).some((runtime) =>
        CLIENT_ONLY_RUNTIMES.has(runtime)
      )
      if (exposedToClient) {
        errors.push(
          `${label}: secret variable cannot be declared on client-only dashboard runtime.`
        )
      }
    }
  }
}

const posthogEntry = ENV_CONTRACT.find((entry) => entry.name === 'PUBLIC_POSTHOG_KEY')
if (!posthogEntry || posthogEntry.productionOnly !== true) {
  errors.push('PUBLIC_POSTHOG_KEY must remain declared with productionOnly: true.')
}

// Verify zero committed secret .env files in git.
const allowedExampleSet = new Set(ENV_POLICY.allowedPublicExampleFiles ?? [])
try {
  const trackedFiles = execFileSync('git', ['ls-files'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  for (const filePath of trackedFiles) {
    const baseName = path.basename(filePath)
    if (!baseName.startsWith('.env')) continue

    if (!allowedExampleSet.has(filePath)) {
      errors.push(
        `Committed .env secret file forbidden in git: "${filePath}". Only sanitized .env.example is allowed.`
      )
    }
  }
} catch (error) {
  errors.push(
    `Could not inspect git tracked files for committed .env secrets: ${error instanceof Error ? error.message : String(error)}`
  )
}

// Verify sanitized .env.example contains no non-empty values for secret variables.
const envExamplePath = path.join(REPO_ROOT, '.env.example')
if (existsSync(envExamplePath)) {
  const lines = readFileSync(envExamplePath, 'utf8').split(/\r?\n/u)
  for (const [index, rawLine] of lines.entries()) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eqIndex = line.indexOf('=')
    if (eqIndex <= 0) continue
    const key = line.slice(0, eqIndex).trim()
    const value = line.slice(eqIndex + 1).trim()
    if (secretNames.has(key) && value.length > 0) {
      errors.push(
        `.env.example:${index + 1}: secret variable ${key} must have an empty value in the public template.`
      )
    }
  }
}

if (errors.length > 0) {
  console.error('AOHYS environment contract check failed:')
  for (const err of errors) {
    console.error(`  - ${err}`)
  }
  process.exit(1)
}

const publicCount = ENV_CONTRACT.filter((e) => e.visibility === 'public').length
const secretCount = ENV_CONTRACT.filter((e) => e.visibility === 'secret').length

console.log(
  `env contract ok: ${ENV_CONTRACT.length} variables (${publicCount} public, ${secretCount} secret) across ${VALID_RUNTIMES.length} runtimes; zero committed .env secret files.`
)
