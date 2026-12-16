export interface BrandConfig {
  readonly name: string
  readonly canonicalHost: string
  readonly canonicalOrigin: string
  readonly productionOrigins: readonly string[]
  readonly dashboardBasePath: string
  readonly contactEmail: string
  readonly postHogIngestPath: string
}

export const BRAND_CONFIG: BrandConfig = {
  name: 'AOHYS',
  canonicalHost: 'aohys.com',
  canonicalOrigin: 'https://aohys.com',
  productionOrigins: ['https://aohys.com', 'https://www.aohys.com'],
  dashboardBasePath: '/dashboard',
  contactEmail: 'alejandro.ortiz@aohys.com',
  postHogIngestPath: '/ingest',
} as const

export function getBrandOrigin(override?: string): string {
  const candidate = override?.trim()
  if (candidate && candidate.length > 0) {
    return candidate.replace(/\/+$/u, '')
  }
  return BRAND_CONFIG.canonicalOrigin
}

export function getDashboardOrigin(siteOriginOverride?: string): string {
  return `${getBrandOrigin(siteOriginOverride)}${BRAND_CONFIG.dashboardBasePath}`
}
