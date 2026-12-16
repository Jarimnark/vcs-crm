import type { AccountStatus, AccountType } from '@/db/schema'

export const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  client: 'Client',
  supplier: 'Supplier',
  manufacturer: 'Manufacturer',
  service_provider: 'Service provider',
  logistics: 'Logistics',
}

export const ACCOUNT_STATUS_LABEL: Record<AccountStatus, string> = {
  active: 'Active',
  prospect: 'Prospect',
  inactive: 'Inactive',
}
