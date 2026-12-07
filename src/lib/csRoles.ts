// Who can own a task: Kyle or one of the eight agent roles. Pure data, safe to import from client components.
export const TASK_OWNERS: { role: string; label: string }[] = [
  { role: 'kyle', label: 'You' },
  { role: 'chief-of-staff', label: 'Rosemary, Chief of Staff' },
  { role: 'cmo', label: 'Marti, CMO' },
  { role: 'cso', label: 'Sal, CSO' },
  { role: 'coo', label: 'Ollie, COO' },
  { role: 'cfo', label: 'Finny, CFO' },
  { role: 'cto', label: 'Tess, CTO' },
  { role: 'customer-officer', label: 'Cassie, Customer Officer' },
  { role: 'creative-director', label: 'Cleo, Chief Creative Officer' },
]
export const OWNER_ROLES = new Set(TASK_OWNERS.map(o => o.role))
