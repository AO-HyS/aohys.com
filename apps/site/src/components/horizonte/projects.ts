import { brandPastels } from "@aohys/core/brand-tokens";
import type { Locale } from "@aohys/core/domain";

/*
  Presentation data for the Horizonte lens. Facts (titles, outcomes, roles,
  statuses, case copy) stay in the Public Content Graph; this file only holds
  what the lens needs to draw each product: its pastel, the texture framing
  and the three short part labels that orbit the sphere.
*/

type Localized = Record<Locale, string>;

export type GhostKind =
  | "calendar"
  | "range"
  | "sidebar"
  | "chat"
  | "plan"
  | "chart"
  | "list"
  | "doc"
  | "board"
  | "page"
  | "split"
  | "form";

export interface HorizonteProject {
  contentId: string;
  live: boolean;
  tint: string;
  texture: string;
  size: [number, number];
  /* Lens centre in texture UV (0..1) and the fraction of the image height spanning the diameter. */
  focus: { x: number; y: number; zoom: number };
  short: Localized;
  parts: [GhostPart, GhostPart, GhostPart];
  alt: Localized;
}

export interface GhostPart {
  kind: GhostKind;
  label: Localized;
}

export const HORIZONTE_PASTELS = {
  honey: brandPastels.honey,
  olive: brandPastels.olive,
  apricot: brandPastels.apricot,
} as const;

export const HORIZONTE_PROJECTS: HorizonteProject[] = [
  {
    contentId: "case-study:the-barber-central",
    live: true,
    tint: brandPastels.apricot,
    texture: "/images/proof/barber-central-salon-art.png",
    size: [326, 326],
    focus: { x: 0.5, y: 0.43, zoom: 0.72 },
    short: {
      es: "Reservas en línea, WhatsApp, anticipos con Mercado Pago y operación diaria en producción.",
      en: "Online booking, WhatsApp, Mercado Pago deposits and daily salon operations in production.",
    },
    alt: {
      es: "Escena editorial de Central Belleza (The Barber Central) en producción.",
      en: "Editorial scene from Central Belleza (The Barber Central) in production.",
    },
    parts: [
      { kind: "calendar", label: { es: "Reservas", en: "Booking" } },
      { kind: "sidebar", label: { es: "Operación", en: "Operations" } },
      { kind: "chat", label: { es: "WhatsApp", en: "WhatsApp" } },
    ],
  },
  {
    contentId: "case-study:nutri-plan",
    live: true,
    tint: brandPastels.olive,
    texture: "/images/proof/nutri-plan-hero-art.png",
    size: [640, 427],
    focus: { x: 0.5, y: 0.5, zoom: 0.92 },
    short: {
      es: "Consulta clínica, planes de alimentación y portal del paciente en producción.",
      en: "Clinical consultations, meal plans and a patient portal live in production.",
    },
    alt: {
      es: "Ilustración editorial de consulta nutricional en NutriPlan Digital.",
      en: "Editorial illustration of a nutrition consultation in NutriPlan Digital.",
    },
    parts: [
      { kind: "calendar", label: { es: "Consulta", en: "Consultations" } },
      { kind: "plan", label: { es: "Plan y portal", en: "Plans & portal" } },
      { kind: "chart", label: { es: "Seguimiento", en: "Progress" } },
    ],
  },
  {
    contentId: "case-study:planeta-aula",
    live: false,
    tint: brandPastels.honey,
    texture: "/images/proof/planeta-aula-medallion.png",
    size: [512, 512],
    focus: { x: 0.5, y: 0.5, zoom: 0.76 },
    short: {
      es: "Planeación didáctica dictada por voz para primaria SEP, lista en Word y PDF.",
      en: "Voice-dictated SEP lesson planning for primary teachers, exported to Word and PDF.",
    },
    alt: {
      es: "Medallón editorial de Planeta Aula: docente dictando su planeación de primaria.",
      en: "Planeta Aula editorial medallion: a teacher dictating a primary school lesson plan.",
    },
    parts: [
      { kind: "chat", label: { es: "Dictado por voz", en: "Voice dictation" } },
      { kind: "doc", label: { es: "Currículo SEP", en: "SEP curriculum" } },
      { kind: "page", label: { es: "Word y PDF", en: "Word & PDF" } },
    ],
  },
  {
    contentId: "case-study:eteria",
    live: true,
    tint: brandPastels.honey,
    texture: "/images/horizonte/lens-eteria.jpg",
    size: [1200, 630],
    focus: { x: 0.52, y: 0.5, zoom: 0.94 },
    short: {
      es: "Propuestas y operación de eventos, de la primera consulta al cierre.",
      en: "Event proposals and operations, from the first inquiry to closeout.",
    },
    alt: {
      es: "Fotografía de la landing pública de ETERIA: mesa de celebración al aire libre con flores marfil.",
      en: "Photograph from the ETERIA public landing: an outdoor celebration table with ivory flowers.",
    },
    parts: [
      { kind: "list", label: { es: "Prospectos", en: "Leads" } },
      { kind: "doc", label: { es: "Propuestas", en: "Proposals" } },
      {
        kind: "board",
        label: { es: "Operación del evento", en: "Event operations" },
      },
    ],
  },
  {
    contentId: "case-study:casa-roca",
    live: true,
    tint: brandPastels.lime,
    texture: "/images/proof/casa-roca-value-v2.jpg",
    size: [1432, 960],
    focus: { x: 0.31, y: 0.56, zoom: 0.42 },
    short: {
      es: "El sitio de una estancia y las reservaciones que maneja su equipo.",
      en: "A hospitality website and the reservations its staff manage.",
    },
    alt: {
      es: "Galerías del sitio Casa Roca en producción.",
      en: "Galleries page of the live Casa Roca website.",
    },
    parts: [
      { kind: "page", label: { es: "Contenido", en: "Content" } },
      { kind: "range", label: { es: "Reservaciones", en: "Reservations" } },
      {
        kind: "list",
        label: { es: "Entradas y salidas", en: "Check-in / out" },
      },
    ],
  },
  {
    contentId: "architecture",
    live: true,
    tint: brandPastels.sand,
    texture: "/images/horizonte/lens-architecture.jpg",
    size: [1024, 1024],
    focus: { x: 0.5, y: 0.5, zoom: 0.76 },
    short: {
      es: "Este sitio, su CMS en Workers y el AO Stack con el que desarrollo.",
      en: "This website, its Workers CMS and the AO Stack behind my products.",
    },
    alt: {
      es: "Arquitectura del sitio AOHYS y su sistema de desarrollo.",
      en: "Architecture of the AOHYS website and development system.",
    },
    parts: [
      { kind: "split", label: { es: "AO Stack", en: "AO Stack" } },
      { kind: "form", label: { es: "CMS propio", en: "Custom CMS" } },
      {
        kind: "board",
        label: { es: "Verificación real", en: "Real verification" },
      },
    ],
  },
];

export function getHorizonteProject(contentId: string) {
  return HORIZONTE_PROJECTS.find((project) => project.contentId === contentId);
}

/* Position a texture inside a circle exactly like the lens shader maps it. */
export function fitStyle(project: Pick<HorizonteProject, "size" | "focus">) {
  const ratio = project.size[0] / project.size[1];
  const halfH = 0.5 * project.focus.zoom;
  const halfW = halfH / ratio;
  const w = 100 / (2 * halfW);
  const h = 100 / (2 * halfH);
  return `--w:${w.toFixed(3)}%;--h:${h.toFixed(3)}%;--l:${(50 - project.focus.x * w).toFixed(3)}%;--t:${(50 - project.focus.y * h).toFixed(3)}%;`;
}

export type LensPhoto = Pick<
  HorizonteProject,
  "texture" | "size" | "focus" | "tint" | "alt"
>;

/* Generated photographs for interior-page lenses (brief: .impeccable/mocks/lens-textures-20260925/). */
export const PAGE_LENS_PHOTOS: Record<
  "resume" | "practice" | "contact" | "privacy" | "architecture",
  LensPhoto
> = {
  resume: {
    texture: "/images/horizonte/lens-resume.jpg",
    size: [1024, 1024],
    focus: { x: 0.5, y: 0.54, zoom: 0.72 },
    tint: brandPastels.olive,
    alt: {
      es: "Escritorio de roble con un cuaderno de bocetos de interfaz, notas pastel y café.",
      en: "Oak desk with a notebook of interface sketches, pastel notes and coffee.",
    },
  },
  practice: {
    texture: "/images/horizonte/lens-practice.jpg",
    size: [1024, 1024],
    focus: { x: 0.5, y: 0.52, zoom: 0.74 },
    tint: brandPastels.lime,
    alt: {
      es: "Bloques pastel de cerámica y roble ensamblados en un sistema equilibrado.",
      en: "Pastel ceramic and oak blocks assembled into a balanced system.",
    },
  },
  contact: {
    texture: "/images/horizonte/lens-contact.jpg",
    size: [1024, 1024],
    focus: { x: 0.5, y: 0.53, zoom: 0.72 },
    tint: brandPastels.honey,
    alt: {
      es: "Dos tazas de café frente a frente en una mesa soleada, con un cuaderno y una pluma.",
      en: "Two coffee cups facing each other on a sunny table, with a notebook and pen.",
    },
  },
  privacy: {
    texture: "/images/horizonte/lens-privacy.jpg",
    size: [1024, 1024],
    focus: { x: 0.5, y: 0.53, zoom: 0.72 },
    tint: brandPastels.apricot,
    alt: {
      es: "Un sobre detrás de vidrio esmerilado y una llave de latón sobre lino.",
      en: "An envelope behind frosted glass and a brass key on linen.",
    },
  },
  architecture: {
    texture: "/images/horizonte/lens-architecture.jpg",
    size: [1024, 1024],
    focus: { x: 0.5, y: 0.5, zoom: 0.76 },
    tint: brandPastels.honey,
    alt: {
      es: "Maqueta de cinco capas translúcidas en pastel unidas por pernos de latón.",
      en: "Model of five translucent pastel layers joined by brass pins.",
    },
  },
};
