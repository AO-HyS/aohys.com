// Deterministic synthetic seed fixtures for AOHYS's hermetic local environment.
//
// ============================================================================
// CONTRACT FOR WAVE 2 (LANE E): `packages/backend/convex/tools/seedLocal.ts`
// ============================================================================
// Export an `internalMutation` named `seedAll` at `tools/seedLocal:seedAll`
// that refuses to run unless `process.env.AOHYS_ENV === "local"`:
//
//   args: {
//     reset: v.optional(v.boolean()),        // When true, clear existing local rows before inserting
//     seedVersion: v.string(),               // e.g. "aohys-local-v1"
//     caseStudyMetadata: v.array(v.object({
//       contentId: v.string(),
//       status: caseStudyStatusValidator,
//       evidenceStatus: caseStudyEvidenceStatusValidator,
//       updatedAt: v.number(),
//     })),
//     projectDrafts: v.array(v.object({
//       contentId: v.string(),
//       locale: localeValidator,
//       localizedSlug: v.optional(v.string()),
//       title: v.string(),
//       summary: v.string(),
//       seoDescription: v.string(),
//       projectUrl: v.optional(v.string()),
//       ctaLabel: v.string(),
//       ctaHref: v.string(),
//       achievements: v.string(),
//       structureNotes: v.string(),
//       updatedAt: v.number(),
//       publishedAt: v.optional(v.number()),
//     })),
//     leads: v.array(v.object({
//       name: v.string(),
//       email: v.string(),
//       company: v.optional(v.string()),
//       phone: v.optional(v.string()),
//       preferredContactPath: v.optional(preferredContactPathValidator),
//       consentToContact: v.optional(v.boolean()),
//       intent: leadIntentValidator,
//       message: v.string(),
//       sourcePath: v.string(),
//       locale: localeValidator,
//       referrer: v.optional(v.string()),
//       status: leadStatusValidator,
//       spamSignals: v.optional(v.object({ elapsedMs: v.optional(v.number()) })),
//       createdAt: v.number(),
//       updatedAt: v.number(),
//     })),
//     resumeDrafts: v.array(v.object({
//       locale: localeValidator,
//       contentJson: v.string(),
//       updatedAt: v.number(),
//       publishedAt: v.optional(v.number()),
//     })),
//     resumeVersions: v.array(v.object({
//       locale: localeValidator,
//       version: v.string(),
//       pdfPath: v.string(),
//       isPublished: v.boolean(),
//       createdAt: v.number(),
//       publishedAt: v.optional(v.number()),
//     })),
//     mediaMetadata: v.array(v.object({
//       storageProvider: mediaStorageProviderValidator,
//       storageKey: v.string(),
//       publicUrl: v.optional(v.string()),
//       altText: v.string(),
//       contentId: v.optional(v.string()),
//       usage: mediaUsageValidator,
//       status: mediaStatusValidator,
//       locale: v.optional(localeValidator),
//       selectedForPublic: v.optional(v.boolean()),
//       selectedForPublicAt: v.optional(v.number()),
//       createdAt: v.number(),
//       updatedAt: v.number(),
//     })),
//     siteSettings: v.array(v.object({
//       key: v.string(),
//       environment: environmentValidator,
//       value: v.string(),
//       classification: siteSettingClassificationValidator,
//       updatedAt: v.number(),
//     })),
//     publication: v.object({
//       request: v.object({
//         requestKey: v.string(),
//         sourceRevision: v.string(),
//         scope: publicationScopeValidator,
//         contentId: v.optional(v.string()),
//         locale: v.optional(localeValidator),
//         targetEnvironment: releaseEnvironmentValidator,
//         requestedBy: v.string(),
//         state: publicationRequestStateValidator,
//         retryable: v.optional(v.boolean()),
//         latestAttemptNumber: v.number(),
//         publishedAt: v.number(),
//         projectDraftsPublished: v.number(),
//         resumeDraftsPublished: v.number(),
//         mediaPublished: v.number(),
//         createdAt: v.number(),
//         updatedAt: v.number(),
//       }),
//       attempt: v.object({
//         publicationAttemptId: v.string(),
//         attemptNumber: v.number(),
//         state: publicationAttemptStateValidator,
//         retryable: v.boolean(),
//         claimedAt: v.optional(v.number()),
//         providerRunId: v.optional(v.string()),
//         providerRunUrl: v.optional(v.string()),
//         providerGitRef: v.optional(v.string()),
//         providerReleaseSha: v.optional(v.string()),
//         createdAt: v.number(),
//         updatedAt: v.number(),
//       }),
//       receipt: v.object({
//         publicationAttemptId: v.string(),
//         requestKey: v.string(),
//         targetEnvironment: releaseEnvironmentValidator,
//         gitRef: v.optional(v.string()),
//         runId: v.string(),
//         runUrl: v.string(),
//         sha: v.string(),
//         smokePassed: v.literal(true),
//         receivedAt: v.number(),
//       }),
//     }),
//     auditEvents: v.array(v.object({
//       actorKind: auditActorKindValidator,
//       actorId: v.optional(v.string()),
//       actorEmail: v.optional(v.string()),
//       deployment: v.optional(v.string()),
//       credential: v.optional(operatorCredentialValidator),
//       authorizationRef: v.optional(v.string()),
//       operatorLabel: v.optional(v.string()),
//       causedBy: v.optional(v.string()),
//       verb: v.string(),
//       target: v.record(v.string(), v.string()),
//       outcome: auditOutcomeValidator,
//       correlationId: v.optional(v.string()),
//       at: v.number(),
//     })),
//   }
import { runLocalConvex } from "./backend.mjs";
import { DEFAULT_PORTS, log } from "./util.mjs";

export const SEED_VERSION = "aohys-local-v1";
export const SEED_ANCHOR_MS = Date.parse("2026-10-01T18:00:00.000Z");

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const CASE_STUDY_SPECS = Object.freeze([
  {
    contentId: "case-study:eteria",
    status: "production-proof",
    evidenceStatus: "published",
    projectUrl: "https://eteria.mx",
    imagePath: "/images/proof/eteria-garden-blue-table-og.jpg",
    imageAlt:
      "ETERIA outdoor celebration table styled with blue textiles, ivory flowers, and layered place settings",
    en: {
      localizedSlug: "eteria",
      title: "ETERIA — Luxury Event Rental Platform",
      summary:
        "Bilingual editorial storefront and operational catalog built for a luxury event rental studio in Veracruz.",
      seoDescription:
        "Case study: how AOHYS architected ETERIA with fast edge rendering, curated editorial media, and low-friction inquiry routing.",
      ctaLabel: "Discuss a similar build",
      ctaHref: "/contact",
      achievements:
        "Delivered sub-second editorial catalog pages with structured media curation and direct inquiry attribution.\n\nEliminated manual catalog PDFs by unifying inventory photography, availability notes, and bilingual copy.",
      structureNotes:
        "Static-first Astro storefront backed by edge caching and typed content contracts.\n\nStrict CSP headers, responsive AVIF/JPEG media pipeline, and zero client bloat on public routes.",
    },
    es: {
      localizedSlug: "eteria",
      title: "ETERIA — Plataforma de Renta para Eventos de Lujo",
      summary:
        "Escaparate editorial bilingüe y catálogo operativo diseñado para un estudio de renta de mobiliario para eventos en Veracruz.",
      seoDescription:
        "Caso de estudio: cómo AOHYS diseñó ETERIA con entrega rápida en el edge, curación fotográfica y captación directa.",
      ctaLabel: "Platicar sobre un proyecto similar",
      ctaHref: "/es/contacto",
      achievements:
        "Páginas editoriales con carga menor a un segundo, curación visual estructurada y atribución directa de consultas.\n\nSe reemplazaron catálogos en PDF manuales por un sistema unificado de fotografía y contenido bilingüe.",
      structureNotes:
        "Sitio Astro static-first con caché en el edge y contratos de contenido tipados.\n\nCabeceras CSP estrictas, pipeline de imágenes responsivo y cero peso innecesario en rutas públicas.",
    },
  },
  {
    contentId: "case-study:casa-roca",
    status: "production-proof",
    evidenceStatus: "published",
    projectUrl: "https://casa-roca.mx",
    imagePath: "/images/proof/casa-roca-gallery-v2.jpg",
    imageAlt: "Casa Roca destination gallery and hospitality value story",
    en: {
      localizedSlug: "casa-roca",
      title: "Casa Roca — Boutique Hotel Operations & Direct Booking",
      summary:
        "Direct hospitality storefront and real-time reservation, ledger, and housekeeping workspace.",
      seoDescription:
        "Case study: Casa Roca direct booking site and Convex-backed hotel operations dashboard built by AOHYS.",
      ctaLabel: "Request an architecture review",
      ctaHref: "/contact",
      achievements:
        "Unified front-desk reservations, payment ledgers, and guest communications into one real-time operational workspace.\n\nReduced OTA dependency with a fast bilingual destination site designed around direct booking intent.",
      structureNotes:
        "Monorepo separating the public Astro experience, private React operations SPA, and transactional Convex backend.\n\nRole-scoped authorization, immutable financial ledger entries, and hermetic local verification.",
    },
    es: {
      localizedSlug: "casa-roca",
      title: "Casa Roca — Operación Hotelera Boutique y Reserva Directa",
      summary:
        "Sitio de hospitalidad directa y tablero en tiempo real para reservas, caja y operación diaria.",
      seoDescription:
        "Caso de estudio: sitio de reserva directa y sistema operativo hotelero con Convex construido por AOHYS.",
      ctaLabel: "Solicitar revisión de arquitectura",
      ctaHref: "/es/contacto",
      achievements:
        "Se unificaron reservas de recepción, control de pagos y seguimiento de huéspedes en un solo espacio en tiempo real.\n\nMayor captación directa gracias a un sitio bilingüe rápido enfocado en la intención de reserva.",
      structureNotes:
        "Monorepo que separa el sitio público en Astro, el tablero privado en React y el backend transaccional en Convex.\n\nAutorización por roles, libro contable inmutable y entorno local hermético.",
    },
  },
  {
    contentId: "case-study:the-barber-central",
    status: "production-proof",
    evidenceStatus: "published",
    projectUrl: "https://centralbelleza.app",
    imagePath: "/images/proof/barber-central-live-hero.png",
    imageAlt: "Central Belleza live booking and salon operations website",
    en: {
      localizedSlug: "the-barber-central",
      title: "Central Belleza — Booking & Salon Operations",
      summary:
        "Live public booking, business directory, staff schedules, walk-in queues, WhatsApp booking flows and Mercado Pago deposits.",
      seoDescription:
        "Case study: Central Belleza (The Barber Central) live scheduling and salon operations platform.",
      ctaLabel: "Explore product delivery",
      ctaHref: "/contact",
      achievements:
        "Launched centralbelleza.app with online booking, WhatsApp Cloud API rescheduling, Mercado Pago deposits and Stripe SaaS billing.\n\nBuilt branch-level schedule views with clear availability boundaries and automated reminders.",
      structureNotes:
        "AO Stack: Astro landing Worker, TanStack Start SSR dashboard, Convex + Effect v4 backend, Base UI + Phosphor and Alchemy v2.\n\nProtected by six TLA+/TLC formal specs covering appointments, webhooks, outbound effects and signup.",
    },
    es: {
      localizedSlug: "the-barber-central",
      title: "Central Belleza — Reservas y Operación de Salones",
      summary:
        "Plataforma en producción de reservas, directorio, agenda del personal, fila sin cita, WhatsApp y anticipos con Mercado Pago.",
      seoDescription:
        "Caso de estudio: plataforma en producción Central Belleza (The Barber Central) para reservas y operación diaria.",
      ctaLabel: "Explorar entrega de producto",
      ctaHref: "/es/contacto",
      achievements:
        "Publicado en centralbelleza.app con reservas en línea, cambios por WhatsApp Cloud API, anticipos Mercado Pago y cobro SaaS en Stripe.\n\nVistas de agenda con reglas claras de disponibilidad y recordatorios automáticos.",
      structureNotes:
        "AO Stack: Astro Worker, dashboard en TanStack Start SSR, Convex + Effect v4, Base UI + Phosphor y Alchemy v2.\n\nRespaldado por seis especificaciones formales TLA+/TLC en citas, webhooks y efectos salientes.",
    },
  },
  {
    contentId: "case-study:nutri-plan",
    status: "production-proof",
    evidenceStatus: "published",
    projectUrl: "https://nutriplandigital.com",
    imagePath: "/images/proof/nutri-plan-live-hero.png",
    imageAlt: "NutriPlan Digital live clinical nutrition website",
    en: {
      localizedSlug: "nutri-plan",
      title: "NutriPlan Digital — Clinical Nutrition Platform",
      summary:
        "Live clinical workspace and patient portal for longitudinal records (NOM-004/024), meal plans, workouts and 4-role clinic RBAC.",
      seoDescription:
        "Case study: NutriPlan Digital live clinical nutrition workspace and patient portal.",
      ctaLabel: "Start a product build",
      ctaHref: "/contact",
      achievements:
        "Launched nutriplandigital.com and app.nutriplandigital.com with longitudinal clinical records, immutable consultations and a Patient Portal.\n\nUnified meal templates, anthropometric tracking and audited clinic-patient messaging.",
      structureNotes:
        "AO Stack: TanStack Start SSR, Astro Worker, Convex + Effect v4, XState v5, Base UI + Phosphor and Alchemy v2.\n\nSix TLA+/TLC formal suites covering clinical access, consultations, billing, appointments and private media.",
    },
    es: {
      localizedSlug: "nutri-plan",
      title: "NutriPlan Digital — Plataforma Clínica de Nutrición",
      summary:
        "Plataforma clínica en producción con expediente longitudinal (NOM-004/024), planes personalizados y portal del paciente con RBAC de 4 roles.",
      seoDescription:
        "Caso de estudio: plataforma clínica en producción NutriPlan Digital y portal del paciente.",
      ctaLabel: "Iniciar un proyecto",
      ctaHref: "/es/contacto",
      achievements:
        "Publicado en nutriplandigital.com y app.nutriplandigital.com con expediente longitudinal, consultas inmutables y Portal del Paciente.\n\nUnificó plantillas de planes, seguimiento antropométrico y mensajería auditada.",
      structureNotes:
        "AO Stack: TanStack Start SSR, Astro Worker, Convex + Effect v4, XState v5, Base UI + Phosphor y Alchemy v2.\n\nSeis modelos formales TLA+/TLC para acceso clínico, consultas, facturación y medios privados.",
    },
  },
  {
    contentId: "case-study:planeta-aula",
    status: "active-build",
    evidenceStatus: "sanitized",
    projectUrl: "https://planeta-aula-landing-preview.a-ortizcrr.workers.dev",
    imagePath: "/images/proof/planeta-aula-live-hero.png",
    imageAlt:
      "Planeta Aula preview landing page for voice-dictated lesson planning",
    en: {
      localizedSlug: "planeta-aula",
      title: "Planeta Aula — Voice-Dictated Lesson Planning",
      summary:
        "Voice-dictated SEP primary lesson planning (grades 1–6) exported to editable Word and PDF across web and Expo mobile.",
      seoDescription:
        "Case study: Planeta Aula web and mobile SEP lesson planning platform built on the full AO Stack.",
      ctaLabel: "Discuss a cross-platform build",
      ctaHref: "/contact",
      achievements:
        "Built curated SEP 2025 curriculum catalogs, voice dictation flows, immutable teacher revisions and real .docx/.pdf exports.\n\nConverged web, Expo React Native mobile and Convex backend on shared Effect v4 domain schemas.",
      structureNotes:
        "Flagship AO Stack implementation: Effect v4 schemas, XState v5 machines across web and mobile, Base UI + Phosphor and Alchemy v2.\n\nFour TLA+/TLC formal models verifying consumption ledger, subscription sync, plan approval and account purge.",
    },
    es: {
      localizedSlug: "planeta-aula",
      title: "Planeta Aula — Planeación Didáctica Dictada por Voz",
      summary:
        "Planeación didáctica de primaria SEP (1.º a 6.º) dictada por voz y exportable a Word y PDF en web y móvil Expo.",
      seoDescription:
        "Caso de estudio: Planeta Aula en web y móvil sobre la arquitectura completa del AO Stack.",
      ctaLabel: "Platicar sobre un producto multiplataforma",
      ctaHref: "/es/contacto",
      achievements:
        "Catálogo curado SEP 2025, dictado por voz, revisiones inmutables de fuentes docentes y exportación real a .docx y .pdf.\n\nConvergencia de web, app móvil Expo React Native y backend Convex sobre esquemas Effect v4.",
      structureNotes:
        "Implementación de referencia del AO Stack: esquemas Effect v4, máquinas XState v5 en web y móvil, Base UI + Phosphor y Alchemy v2.\n\nCuatro modelos formales TLA+/TLC para ledger, suscripciones, aprobación de planes y purga de cuenta.",
    },
  },
  {
    contentId: "case-study:enterprise-systems",
    status: "enterprise-confidential",
    evidenceStatus: "sanitized",
    projectUrl: "https://aohys.com/case-studies/enterprise-systems",
    imagePath: "/images/proof/enterprise-systems-map-v2.svg",
    imageAlt: "Enterprise systems and operational flow map",
    en: {
      localizedSlug: "enterprise-systems",
      title: "Enterprise Systems — Legacy Modernization & Integration",
      summary:
        "Sanitized architecture engagements modernizing high-stakes operational workflows without service disruption.",
      seoDescription:
        "Case study: incremental modernization of enterprise operational systems with explicit boundaries and zero-downtime cutovers.",
      ctaLabel: "Plan a modernization",
      ctaHref: "/contact",
      achievements:
        "Replaced brittle manual handoffs with audited, contract-checked integration boundaries.\n\nDelivered incremental cutovers that preserved daily business continuity across distributed teams.",
      structureNotes:
        "Strangler-fig boundaries with typed contracts, idempotent workers, and replayable operational events.\n\nObservability-first rollouts with explicit rollback criteria and compliance boundaries.",
    },
    es: {
      localizedSlug: "enterprise-systems",
      title: "Sistemas Empresariales — Modernización e Integración",
      summary:
        "Intervenciones de arquitectura sanitizadas para modernizar flujos operativos críticos sin detener la operación.",
      seoDescription:
        "Caso de estudio: modernización incremental de sistemas empresariales con fronteras explícitas y migraciones sin interrupciones.",
      ctaLabel: "Planear una modernización",
      ctaHref: "/es/contacto",
      achievements:
        "Se sustituyeron traspasos manuales frágiles por integraciones auditadas y validadas por contrato.\n\nMigraciones incrementales que preservaron la continuidad operativa de equipos distribuidos.",
      structureNotes:
        "Patrón strangler-fig con contratos tipados, workers idempotentes y eventos reproducibles.\n\nDespliegues con observabilidad desde el día uno y criterios explícitos de reversión.",
    },
  },
  {
    contentId: "case-study:engineering-practice",
    status: "engineering-practice",
    evidenceStatus: "published",
    projectUrl: "https://github.com/AO-HyS/aohys.com",
    imagePath: "/images/proof/engineering-practice-release-cycle.svg",
    imageAlt:
      "Engineering practice release cycle and verification architecture",
    en: {
      localizedSlug: "engineering-practice",
      title: "Engineering Practice — Verification & Release Architecture",
      summary:
        "How AOHYS structures monorepos, environment contracts, hermetic local stacks, and auditable releases.",
      seoDescription:
        "Case study: AOHYS engineering practice covering typed domain contracts, hermetic local verification, and deterministic releases.",
      ctaLabel: "Work with AOHYS",
      ctaHref: "/contact",
      achievements:
        "Established repeatable hermetic local environments and evidence-backed release gates across production systems.\n\nEliminated environment drift by validating runtime contracts before preview and production promotion.",
      structureNotes:
        "Shared domain vocabulary packages, explicit boundary validators, and append-only audit logs.\n\nLocal-first development with self-hosted Convex and real-browser verification.",
    },
    es: {
      localizedSlug: "engineering-practice",
      title: "Práctica de Ingeniería — Verificación y Arquitectura de Releases",
      summary:
        "Cómo AOHYS estructura monorepos, contratos de entorno, entornos locales herméticos y lanzamientos auditables.",
      seoDescription:
        "Caso de estudio: práctica de ingeniería de AOHYS con contratos de dominio, verificación local hermética y releases deterministas.",
      ctaLabel: "Trabajar con AOHYS",
      ctaHref: "/es/contacto",
      achievements:
        "Entornos locales herméticos repetibles y compuertas de lanzamiento respaldadas por evidencia en sistemas productivos.\n\nSe eliminó la deriva entre entornos validando contratos antes de preview y producción.",
      structureNotes:
        "Paquetes compartidos de vocabulario de dominio, validadores de frontera y bitácoras de auditoría append-only.\n\nDesarrollo local-first con Convex autoalojado y verificación real en navegador.",
    },
  },
]);

function buildResumeContent(locale) {
  if (locale === "es") {
    return {
      name: "Alejandro Ortiz",
      role: "Arquitecto de Producto y Sistemas Web",
      location: "Veracruz, México (Remoto)",
      intro:
        "Diseño y construyo sistemas web de producción con foco en claridad operativa, rendimiento y entregas verificables.",
      pdf: {
        label: "Descargar CV (PDF)",
        href: "/resume/aohys-cv-es-2026.10.pdf",
        fileName: "aohys-cv-es-2026.10.pdf",
        description: "Versión editorial imprimible en español.",
      },
      proof: {
        label: "Evidencia verificable",
        title: "Sistemas en producción, no prototipos descartables",
        body: "Cada arquitectura documentada refleja trabajo desplegado con contratos de entorno y observabilidad.",
      },
      contactLinks: [
        {
          label: "Correo",
          href: "mailto:hola@aohys.com",
          text: "hola@aohys.com",
        },
        {
          label: "GitHub",
          href: "https://github.com/AO-HyS",
          text: "github.com/AO-HyS",
        },
      ],
      contextTitle: "Contexto",
      contextLinks: [
        {
          label: "Arquitectura",
          href: "/es/arquitectura",
          text: "Cómo trabajo",
        },
        { label: "Casos", href: "/es/casos", text: "Casos de estudio" },
      ],
      summaryTitle: "Resumen",
      summary: [
        "Más de una década construyendo plataformas web, tableros operativos y arquitectura full-stack en TypeScript.",
      ],
      highlightsTitle: "Logros clave",
      highlights: [
        {
          label: "Hospitalidad y operaciones",
          text: "Arquitectura completa de reservas directas y operación hotelera para Casa Roca.",
        },
        {
          label: "Entrega confiable",
          text: "Sistemas de publicación auditados con contratos de entorno y verificación hermética.",
        },
      ],
      projectsTitle: "Proyectos seleccionados",
      projects: [
        {
          title: "Casa Roca",
          summary:
            "Sitio de reserva directa y tablero operativo en tiempo real.",
          bullets: [
            "Backend transaccional en Convex con autorización por roles.",
            "Entorno local hermético con datos sintéticos deterministas.",
          ],
        },
      ],
      experienceTitle: "Experiencia",
      experience: [
        {
          role: "Fundador y Arquitecto Principal",
          company: "AOHYS",
          period: "2022 — Presente",
          bullets: [
            "Entrega integral de sistemas web para hospitalidad, eventos y operaciones internas.",
          ],
        },
      ],
      skillsTitle: "Capacidades técnicas",
      skills: [
        {
          label: "Arquitectura y Backend",
          items: ["TypeScript", "Convex", "Cloudflare Workers", "Better Auth"],
        },
        {
          label: "Frontend",
          items: ["Astro", "React", "TanStack Router", "Tailwind CSS"],
        },
      ],
      educationTitle: "Formación",
      education: [
        {
          degree: "Ingeniería en Sistemas Computacionales",
          institution: "Instituto Tecnológico de Veracruz",
          period: "2012 — 2016",
        },
      ],
      languagesTitle: "Idiomas",
      languages: ["Español (Nativo)", "Inglés (Profesional)"],
    };
  }

  return {
    name: "Alejandro Ortiz",
    role: "Product & Web Systems Architect",
    location: "Veracruz, Mexico (Remote)",
    intro:
      "I design and build production web systems focused on operational clarity, edge performance, and verifiable delivery.",
    pdf: {
      label: "Download Resume (PDF)",
      href: "/resume/aohys-resume-en-2026.10.pdf",
      fileName: "aohys-resume-en-2026.10.pdf",
      description: "Printable editorial resume in English.",
    },
    proof: {
      label: "Verifiable proof",
      title: "Production systems, not throwaway prototypes",
      body: "Every documented architecture reflects deployed work with explicit environment contracts and observability.",
    },
    contactLinks: [
      {
        label: "Email",
        href: "mailto:hello@aohys.com",
        text: "hello@aohys.com",
      },
      {
        label: "GitHub",
        href: "https://github.com/AO-HyS",
        text: "github.com/AO-HyS",
      },
    ],
    contextTitle: "Context",
    contextLinks: [
      { label: "Architecture", href: "/architecture", text: "How I build" },
      { label: "Case Studies", href: "/case-studies", text: "Selected work" },
    ],
    summaryTitle: "Summary",
    summary: [
      "Over a decade building web platforms, operational dashboards, and full-stack TypeScript architectures.",
    ],
    highlightsTitle: "Selected Highlights",
    highlights: [
      {
        label: "Hospitality & Operations",
        text: "End-to-end direct booking storefront and real-time hotel operations workspace for Casa Roca.",
      },
      {
        label: "Reliable Delivery",
        text: "Audited publication pipelines with environment contracts and hermetic local verification.",
      },
    ],
    projectsTitle: "Selected Projects",
    projects: [
      {
        title: "Casa Roca",
        summary:
          "Direct booking storefront and real-time operational dashboard.",
        bullets: [
          "Transactional Convex backend with role-scoped authorization.",
          "Hermetic local stack with deterministic synthetic fixtures.",
        ],
      },
    ],
    experienceTitle: "Experience",
    experience: [
      {
        role: "Founder & Principal Architect",
        company: "AOHYS",
        period: "2022 — Present",
        bullets: [
          "End-to-end delivery of production web systems for hospitality, events, and internal operations.",
        ],
      },
    ],
    skillsTitle: "Technical Capabilities",
    skills: [
      {
        label: "Architecture & Backend",
        items: ["TypeScript", "Convex", "Cloudflare Workers", "Better Auth"],
      },
      {
        label: "Frontend",
        items: ["Astro", "React", "TanStack Router", "Tailwind CSS"],
      },
    ],
    educationTitle: "Education",
    education: [
      {
        degree: "B.S. in Computer Systems Engineering",
        institution: "Instituto Tecnológico de Veracruz",
        period: "2012 — 2016",
      },
    ],
    languagesTitle: "Languages",
    languages: ["Spanish (Native)", "English (Professional)"],
  };
}

export function buildSeedPayload({ reset = false } = {}) {
  const caseStudyMetadata = CASE_STUDY_SPECS.map((spec, index) => ({
    contentId: spec.contentId,
    status: spec.status,
    evidenceStatus: spec.evidenceStatus,
    updatedAt: SEED_ANCHOR_MS - (6 - index) * DAY_MS,
  }));

  const projectDrafts = CASE_STUDY_SPECS.flatMap((spec, index) => {
    const updatedAt = SEED_ANCHOR_MS - (6 - index) * DAY_MS;
    const publishedAt =
      spec.evidenceStatus === "published" ? updatedAt + HOUR_MS : undefined;

    const seedLocales = ["en", "es"]; // domain-vocabulary-ok
    return seedLocales.map((locale) => {
      const copy = spec[locale];
      return {
        contentId: spec.contentId,
        locale,
        localizedSlug: copy.localizedSlug,
        title: copy.title,
        summary: copy.summary,
        seoDescription: copy.seoDescription,
        projectUrl: spec.projectUrl,
        ctaLabel: copy.ctaLabel,
        ctaHref: copy.ctaHref,
        achievements: copy.achievements,
        structureNotes: copy.structureNotes,
        updatedAt,
        ...(publishedAt !== undefined ? { publishedAt } : {}),
      };
    });
  });

  const leads = [
    {
      name: "Valeria Mendoza",
      email: "valeria@studio-veracruz.example",
      company: "Studio Veracruz",
      phone: "+52 229 555 0101",
      preferredContactPath: "whatsapp",
      consentToContact: true,
      intent: "project",
      message:
        "We need a bilingual storefront and private booking dashboard for our boutique hospitality brand launching next quarter.",
      sourcePath: "/es/contacto",
      locale: "es",
      referrer: "https://aohys.com/es/casos/casa-roca",
      status: "new",
      spamSignals: { elapsedMs: 18400 },
      createdAt: SEED_ANCHOR_MS - 3 * HOUR_MS,
      updatedAt: SEED_ANCHOR_MS - 3 * HOUR_MS,
    },
    {
      name: "Daniel Brooks",
      email: "daniel.brooks@northstar-ops.example",
      company: "Northstar Ops",
      preferredContactPath: "email",
      consentToContact: true,
      intent: "architecture-review",
      message:
        "Looking for an independent architecture review of our multi-tenant Convex + Cloudflare Workers migration plan.",
      sourcePath: "/contact",
      locale: "en",
      referrer: "https://aohys.com/architecture",
      status: "new",
      spamSignals: { elapsedMs: 24100 },
      createdAt: SEED_ANCHOR_MS - 1 * DAY_MS,
      updatedAt: SEED_ANCHOR_MS - 1 * DAY_MS,
    },
    {
      name: "Sofía Castellanos",
      email: "sofia@clinica-norte.example",
      company: "Clínica Norte",
      phone: "+52 55 5555 0192",
      preferredContactPath: "email",
      consentToContact: true,
      intent: "website",
      message:
        "Queremos rediseñar nuestro sitio clínico con mejor SEO técnico y un portal privado para seguimiento de pacientes.",
      sourcePath: "/es/contacto",
      locale: "es",
      referrer: "https://aohys.com/es/casos/nutri-plan",
      status: "reviewing",
      spamSignals: { elapsedMs: 31200 },
      createdAt: SEED_ANCHOR_MS - 4 * DAY_MS,
      updatedAt: SEED_ANCHOR_MS - 2 * DAY_MS,
    },
    {
      name: "Marcus Chen",
      email: "mchen@atlas-ventures.example",
      company: "Atlas Ventures",
      preferredContactPath: "email",
      consentToContact: true,
      intent: "hiring",
      message:
        "Reaching out regarding a principal full-stack advisory engagement for one of our portfolio companies.",
      sourcePath: "/contact",
      locale: "en",
      referrer: "https://aohys.com/resume",
      status: "closed",
      spamSignals: { elapsedMs: 15900 },
      createdAt: SEED_ANCHOR_MS - 12 * DAY_MS,
      updatedAt: SEED_ANCHOR_MS - 7 * DAY_MS,
    },
  ];

  const resumeLocales = ["en", "es"]; // domain-vocabulary-ok
  const resumeDrafts = resumeLocales.map((locale) => ({
    locale,
    contentJson: JSON.stringify(buildResumeContent(locale)),
    updatedAt: SEED_ANCHOR_MS - 2 * DAY_MS,
    publishedAt: SEED_ANCHOR_MS - 2 * DAY_MS + HOUR_MS,
  }));

  const resumeVersions = [
    {
      locale: "en",
      version: "2026.10-local",
      pdfPath: "/resume/aohys-resume-en-2026.10.pdf",
      isPublished: true,
      createdAt: SEED_ANCHOR_MS - 2 * DAY_MS,
      publishedAt: SEED_ANCHOR_MS - 2 * DAY_MS + HOUR_MS,
    },
    {
      locale: "es",
      version: "2026.10-local",
      pdfPath: "/resume/aohys-cv-es-2026.10.pdf",
      isPublished: true,
      createdAt: SEED_ANCHOR_MS - 2 * DAY_MS,
      publishedAt: SEED_ANCHOR_MS - 2 * DAY_MS + HOUR_MS,
    },
  ];

  const mediaMetadata = CASE_STUDY_SPECS.map((spec, index) => ({
    storageProvider: "external",
    storageKey: `local-seed/${spec.contentId.replace(":", "/")}.asset`,
    publicUrl: spec.imagePath,
    altText: spec.imageAlt,
    contentId: spec.contentId,
    usage:
      spec.contentId === "case-study:engineering-practice"
        ? "architecture"
        : "case-study",
    status: spec.evidenceStatus === "published" ? "published" : "draft",
    locale: "en",
    selectedForPublic: spec.evidenceStatus === "published",
    ...(spec.evidenceStatus === "published"
      ? { selectedForPublicAt: SEED_ANCHOR_MS - (6 - index) * DAY_MS }
      : {}),
    createdAt: SEED_ANCHOR_MS - (7 - index) * DAY_MS,
    updatedAt: SEED_ANCHOR_MS - (6 - index) * DAY_MS,
  }));

  const siteSettings = [
    {
      key: "PUBLIC_WHATSAPP_URL",
      environment: "local",
      value: "https://wa.me/522299020825",
      classification: "public-build-value",
      updatedAt: SEED_ANCHOR_MS - DAY_MS,
    },
  ];

  const publicationRequestKey = "local-seed-pub-2026-10-01";
  const publicationAttemptId = "local-seed-attempt-001";
  const releaseSha = "6c5396e000000000000000000000000000000000";
  const runId = "local-run-1001";
  const runUrl = "http://127.0.0.1:4321/__local/runs/local-run-1001";

  const publication = {
    request: {
      requestKey: publicationRequestKey,
      sourceRevision: releaseSha,
      scope: "all",
      targetEnvironment: "preview",
      requestedBy: "admin@aohys.local",
      state: "deployed",
      retryable: false,
      latestAttemptNumber: 1,
      publishedAt: SEED_ANCHOR_MS - 6 * HOUR_MS,
      projectDraftsPublished: projectDrafts.length,
      resumeDraftsPublished: resumeDrafts.length,
      mediaPublished: mediaMetadata.filter(
        (item) => item.status === "published",
      ).length,
      createdAt: SEED_ANCHOR_MS - 6 * HOUR_MS,
      updatedAt: SEED_ANCHOR_MS - 5 * HOUR_MS,
    },
    attempt: {
      publicationAttemptId,
      attemptNumber: 1,
      state: "acknowledged",
      retryable: false,
      claimedAt: SEED_ANCHOR_MS - 6 * HOUR_MS + 10_000,
      providerRunId: runId,
      providerRunUrl: runUrl,
      providerGitRef: "develop",
      providerReleaseSha: releaseSha,
      createdAt: SEED_ANCHOR_MS - 6 * HOUR_MS,
      updatedAt: SEED_ANCHOR_MS - 5 * HOUR_MS,
    },
    receipt: {
      publicationAttemptId,
      requestKey: publicationRequestKey,
      targetEnvironment: "preview",
      gitRef: "develop",
      runId,
      runUrl,
      sha: releaseSha,
      smokePassed: true,
      receivedAt: SEED_ANCHOR_MS - 5 * HOUR_MS,
    },
  };

  const auditEvents = [
    {
      actorKind: "session",
      actorId: "local_admin_01",
      actorEmail: "admin@aohys.local",
      verb: "publication.request.created",
      target: {
        scope: "all",
        environment: "preview",
      },
      outcome: "committed",
      correlationId: publicationRequestKey,
      at: SEED_ANCHOR_MS - 6 * HOUR_MS,
    },
    {
      actorKind: "system",
      causedBy: SEED_VERSION,
      verb: "local.seed.completed",
      target: {
        environment: "local",
      },
      outcome: "committed",
      correlationId: SEED_VERSION,
      at: SEED_ANCHOR_MS,
    },
  ];

  return {
    reset,
    seedVersion: SEED_VERSION,
    caseStudyMetadata,
    projectDrafts,
    leads,
    resumeDrafts,
    resumeVersions,
    mediaMetadata,
    siteSettings,
    publication,
    auditEvents,
  };
}

export function seedLocalBackend({
  stateDir,
  ports = DEFAULT_PORTS,
  reset = false,
}) {
  const payload = buildSeedPayload({ reset });
  const result = runLocalConvex(
    stateDir,
    ports,
    "tools/seedLocal:seedAll",
    payload,
  );
  log(
    `seeded local Convex backend (${SEED_VERSION}: ${payload.projectDrafts.length} project drafts, ${payload.leads.length} leads, ${payload.resumeDrafts.length} resume drafts, ${payload.mediaMetadata.length} media records)`,
  );
  return result;
}
