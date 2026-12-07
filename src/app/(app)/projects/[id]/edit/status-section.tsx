'use client'

// Status editor — a DS-styled form that reveals extra fields based on the
// chosen status. Server action `setStatusAction` consumes the FormData.

import { useState } from 'react'
import { Button, Field, Select, TextArea, TextInput } from '@/components/vcs'
import { setStatusAction } from '../actions'

type Props = {
  projectId: number
  currentStatus: 'open' | 'won' | 'lost'
  projectType: string
  lostReason: string | null
  competitor: string | null
}

export function StatusSection({ projectId, currentStatus, projectType, lostReason, competitor }: Props) {
  const [status, setStatus] = useState<Props['currentStatus']>(currentStatus)
  return (
    <form action={setStatusAction} style={{ display: 'grid', gap: 16, maxWidth: 560 }}>
      <input type="hidden" name="projectId" value={projectId} />
      <Field label="Status" fieldId="st-status">
        <Select
          id="st-status"
          name="status"
          value={status}
          onChange={(v) => setStatus(v as Props['currentStatus'])}
          options={[
            { value: 'open', label: 'Open' },
            { value: 'won', label: 'Won' },
            { value: 'lost', label: 'Lost' },
          ]}
        />
      </Field>

      {status === 'won' && currentStatus !== 'won' ? (
        <>
          <Field label="Real amount (THB)" fieldId="st-won-amount" required>
            <TextInput
              id="st-won-amount"
              name="wonAmount"
              inputMode="decimal"
              placeholder="e.g. 450000"
              required
            />
          </Field>
          {projectType === 'consumable' ? (
            <Field
              label="Follow-up interval (days)"
              fieldId="st-interval"
              hint="Starts the reorder loop."
            >
              <TextInput id="st-interval" name="wonIntervalDays" type="number" placeholder="e.g. 45" />
            </Field>
          ) : null}
        </>
      ) : null}

      {status === 'lost' ? (
        <>
          <Field label="Lost reason" fieldId="st-reason" required>
            <TextInput id="st-reason" name="lostReason" defaultValue={lostReason ?? ''} required />
          </Field>
          <Field label="Competitor (if known)" fieldId="st-competitor">
            <TextInput id="st-competitor" name="competitor" defaultValue={competitor ?? ''} />
          </Field>
          <Field label="Note" fieldId="st-note">
            <TextArea id="st-note" name="lostNote" rows={3} />
          </Field>
        </>
      ) : null}

      <div>
        <Button type="submit">Update status</Button>
      </div>
    </form>
  )
}
