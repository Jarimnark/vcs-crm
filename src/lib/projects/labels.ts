// Project words shared by the server pages and the client dialogs.
import type { ProjectStatus, ProjectType } from '@/db/schema'

export const PROJECT_TYPES: ProjectType[] = ['equipment', 'consumable', 'part', 'service']

export const PROJECT_TYPE_LABEL: Record<ProjectType, string> = {
  equipment: 'Equipment',
  consumable: 'Consumable',
  part: 'Spare part',
  service: 'Service',
}

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = { open: 'Open', won: 'Won', lost: 'Lost' }

/** Currencies a project can be priced in (the PDF names THB, USD and EUR). */
export const PROJECT_CURRENCIES = ['THB', 'USD', 'EUR'] as const

/** Highest first, as the Mark as won picker lists them. */
export const LADDER_DESC = [100, 90, 80, 70, 60, 50, 40, 30, 20, 10] as const

// The ladder definitions (user-story §2.2) — shown beside the stepper
// (review round 1, supersedes the earlier "no labels" answer). 90/100 differ
// by type (§2.3). 40/60/80 wording is inferred, not client-confirmed (B8).
export function progressDefinition(step: number, type: ProjectType): string {
  switch (step) {
    case 10:
      return 'Lead received'
    case 20:
      return 'Inquiry captured'
    case 30:
      return 'Spec review — supplier request sent'
    case 40:
      return 'Proposal / spec confirmed'
    case 50:
      return 'Quoted — quotation issued to client'
    case 60:
      return 'Client reviewing'
    case 70:
      return 'Negotiation'
    case 80:
      return 'Final terms agreed — PO pending'
    case 90:
      return type === 'consumable' ? 'Won — first order confirmed' : 'PO imminent'
    case 100:
      return type === 'consumable' ? 'Repeat ordering established' : 'PO received'
    default:
      return ''
  }
}

/** "50% · Quoted": the short form for pickers and the ladder label. */
export function progressShort(step: number, type: ProjectType): string {
  return `${step}% · ${progressDefinition(step, type).split(' — ')[0]}`
}
