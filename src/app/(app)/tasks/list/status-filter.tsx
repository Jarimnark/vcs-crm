'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { Select } from '@/components/vcs'

export function StatusFilter({ value }: { value: string }) {
  const router = useRouter()
  const sp = useSearchParams()
  return (
    <div style={{ width: 180 }}>
      <Select
        ariaLabel="Status"
        value={value}
        onChange={(v) => {
          const p = new URLSearchParams(sp?.toString() ?? '')
          if (v === 'open_all') p.delete('status')
          else p.set('status', v)
          p.delete('page')
          router.push(`/tasks/list?${p.toString()}`)
        }}
        options={[
          { value: 'open_all', label: 'Open' },
          { value: 'done', label: 'Done' },
          { value: 'cancelled', label: 'Cancelled' },
        ]}
      />
    </div>
  )
}
