'use client'

// Form DS components — ported from the prototype's e9018b3e.bin bundle.
// Covers: Field wrapper, TextInput, TextArea, Segmented control, PickerField,
// FieldList (project-detail details card), Stepper. One primitive each — no
// behavior beyond what the DS already shows.

import type { CSSProperties, ChangeEvent, ReactNode } from 'react'
import { Icon } from './icon'

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

/* ---------- Field (label + hint + error wrapper) ---------- */

type FieldProps = {
  label: string
  fieldId?: string
  required?: boolean
  hint?: string
  error?: string
  /** Use `group` for a group of controls (radio set, date+time pair, …) so
   * the label is a `<div>` and the role is `group`. Otherwise we render a
   * `<label>` bound to `fieldId`. */
  group?: boolean
  children?: ReactNode
}

export function Field({ label, fieldId, required, hint, error, group, children }: FieldProps) {
  const hintId = fieldId ? `${fieldId}-hint` : undefined
  const labelContent = (
    <>
      {label}
      {required ? (
        <span className="vcs-field__req">
          <span aria-hidden="true"> *</span>
          <span className="vcs-sr"> (required)</span>
        </span>
      ) : null}
    </>
  )

  return (
    <div
      className={cx('vcs-field', error && 'has-error')}
      role={group ? 'group' : undefined}
      aria-labelledby={group && fieldId ? `${fieldId}-label` : undefined}
    >
      {group || !fieldId ? (
        <div className="vcs-field__label" id={fieldId ? `${fieldId}-label` : undefined}>
          {labelContent}
        </div>
      ) : (
        <label className="vcs-field__label" htmlFor={fieldId}>
          {labelContent}
        </label>
      )}
      {children}
      {error ? (
        <div className="vcs-field__error" id={hintId}>
          <Icon name="alert" size={14} />
          {error}
        </div>
      ) : hint ? (
        <div className="vcs-field__hint" id={hintId}>
          {hint}
        </div>
      ) : null}
    </div>
  )
}

/* ---------- TextInput ---------- */

type TextInputProps = {
  id?: string
  name?: string
  type?: 'text' | 'date' | 'time' | 'email' | 'tel' | 'number' | 'url'
  value?: string
  defaultValue?: string
  placeholder?: string
  prefix?: ReactNode
  suffix?: ReactNode
  autoComplete?: string
  required?: boolean
  inputMode?: 'text' | 'numeric' | 'decimal' | 'email' | 'tel' | 'url'
  ariaLabel?: string
  ariaInvalid?: boolean
  ariaDescribedBy?: string
  onChange?: (value: string) => void
}

export function TextInput(p: TextInputProps) {
  const inputProps = {
    id: p.id,
    name: p.name,
    type: p.type ?? 'text',
    className: 'vcs-input__el',
    placeholder: p.placeholder,
    autoComplete: p.autoComplete,
    required: p.required,
    inputMode: p.inputMode,
    'aria-label': p.ariaLabel,
    'aria-invalid': p.ariaInvalid ? true : undefined,
    'aria-describedby': p.ariaDescribedBy,
  }
  const onChange = p.onChange ? (e: ChangeEvent<HTMLInputElement>) => p.onChange!(e.target.value) : undefined
  return (
    <div className="vcs-input">
      {p.prefix ? <span className="vcs-input__affix">{p.prefix}</span> : null}
      {p.value !== undefined ? (
        <input {...inputProps} value={p.value} onChange={onChange ?? (() => {})} />
      ) : (
        <input {...inputProps} defaultValue={p.defaultValue} onChange={onChange} />
      )}
      {p.suffix ? <span className="vcs-input__affix">{p.suffix}</span> : null}
    </div>
  )
}

/* ---------- TextArea ---------- */

type TextAreaProps = {
  id?: string
  name?: string
  rows?: number
  value?: string
  defaultValue?: string
  placeholder?: string
  required?: boolean
  ariaLabel?: string
  ariaInvalid?: boolean
  ariaDescribedBy?: string
  onChange?: (value: string) => void
}

export function TextArea(p: TextAreaProps) {
  const base = {
    id: p.id,
    name: p.name,
    className: 'vcs-textarea',
    rows: p.rows ?? 4,
    placeholder: p.placeholder,
    required: p.required,
    'aria-label': p.ariaLabel,
    'aria-invalid': p.ariaInvalid ? true : undefined,
    'aria-describedby': p.ariaDescribedBy,
  }
  const onChange = p.onChange ? (e: ChangeEvent<HTMLTextAreaElement>) => p.onChange!(e.target.value) : undefined
  return p.value !== undefined ? (
    <textarea {...base} value={p.value} onChange={onChange ?? (() => {})} />
  ) : (
    <textarea {...base} defaultValue={p.defaultValue} onChange={onChange} />
  )
}

/* ---------- Segmented ---------- */

type SegmentedOption<T extends string> = { label: string; value: T }

type SegmentedProps<T extends string> = {
  id?: string
  options: SegmentedOption<T>[]
  value: T
  wrap?: boolean
  ariaLabel?: string
  onChange: (value: T) => void
}

export function Segmented<T extends string>({ id, options, value, wrap, ariaLabel, onChange }: SegmentedProps<T>) {
  return (
    <div
      className={cx('vcs-seg', wrap && 'vcs-seg--wrap')}
      role="radiogroup"
      aria-label={ariaLabel}
      id={id}
    >
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            className={cx('vcs-seg__opt', on && 'is-on')}
            onClick={() => onChange(o.value)}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/* ---------- PickerField (button that opens a picker) ---------- */

type PickerFieldProps = {
  id?: string
  value?: string | null
  placeholder?: string
  disabled?: boolean
  ariaDescribedBy?: string
  onOpen: () => void
}

export function PickerField(p: PickerFieldProps) {
  return (
    <button
      type="button"
      id={p.id}
      className={cx('vcs-picker', !p.value && 'is-empty')}
      onClick={p.onOpen}
      disabled={p.disabled}
      aria-describedby={p.ariaDescribedBy}
      aria-haspopup="dialog"
    >
      <span className="vcs-picker__v">{p.value || p.placeholder || 'Choose…'}</span>
      <Icon name="down" />
    </button>
  )
}

/* ---------- Select (styled native <select>, for the task modal simple case) ---------- */

type SelectOption = { value: string; label: string }

type SelectProps = {
  id?: string
  name?: string
  value?: string
  defaultValue?: string
  options: SelectOption[]
  placeholder?: string
  required?: boolean
  disabled?: boolean
  ariaLabel?: string
  onChange?: (value: string) => void
  style?: CSSProperties
}

export function Select(p: SelectProps) {
  const onChange = p.onChange ? (e: ChangeEvent<HTMLSelectElement>) => p.onChange!(e.target.value) : undefined
  const common = {
    id: p.id,
    name: p.name,
    required: p.required,
    disabled: p.disabled,
    className: 'vcs-picker vcs-picker--select',
    'aria-label': p.ariaLabel,
    style: p.style,
  }
  return (
    <div className="vcs-input" style={{ padding: 0 }}>
      {p.value !== undefined ? (
        <select {...common} value={p.value} onChange={onChange ?? (() => {})}>
          {p.placeholder ? <option value="">{p.placeholder}</option> : null}
          {p.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : (
        <select {...common} defaultValue={p.defaultValue} onChange={onChange}>
          {p.placeholder ? <option value="">{p.placeholder}</option> : null}
          {p.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

/* ---------- FieldList (dl of label/value pairs) ---------- */

type FieldListItem = { label: string; value: ReactNode; href?: string; onOpen?: () => void }

export function FieldList({ items }: { items: FieldListItem[] }) {
  return (
    <dl className="vcs-fields">
      {items.map((it, i) => (
        <div key={i} style={{ display: 'contents' }}>
          <dt>{it.label}</dt>
          <dd>
            {it.href || it.onOpen ? (
              <a
                className="vcs-fields__link"
                href={it.href ?? '#'}
                onClick={(e) => {
                  if (!it.href) e.preventDefault()
                  it.onOpen?.()
                }}
              >
                {it.value}
              </a>
            ) : (
              it.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/* ---------- ProgressLadder ---------- */

const LADDER_STEPS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100] as const

type ProgressLadderProps = {
  value: number
  label?: string
  disabled?: boolean
  ariaLabel?: string
  onChange?: (value: number) => void
}

export function ProgressLadder({ value, label, disabled, ariaLabel, onChange }: ProgressLadderProps) {
  return (
    <div className={cx('vcs-ladder', disabled && 'is-disabled')}>
      <div className="vcs-ladder__steps" role="radiogroup" aria-label={ariaLabel ?? 'Progress'}>
        {LADDER_STEPS.map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === value}
            disabled={disabled}
            className={cx('vcs-ladder__s', n <= value && 'is-fill', n === value && 'is-on')}
            onClick={() => onChange?.(n)}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="vcs-ladder__label">
        <b>{value}%</b> {label ?? ''}
      </div>
    </div>
  )
}

/* ---------- Stepper ---------- */

type StepperProps = {
  id?: string
  value: number
  step?: number
  min?: number
  max?: number
  unit?: string
  ariaLabel?: string
  onChange: (value: number) => void
}

export function Stepper({ id, value, step = 1, min = 0, max = 999, unit, ariaLabel, onChange }: StepperProps) {
  const set = (n: number) => onChange(Math.max(min, Math.min(max, Math.round(n * 100) / 100)))
  return (
    <div className="vcs-stepper" id={id} role="group" aria-label={ariaLabel}>
      <button
        type="button"
        className="vcs-stepper__b"
        onClick={() => set(value - step)}
        disabled={value <= min}
        aria-label="Less"
      >
        <Icon name="minus" />
      </button>
      <output className="vcs-stepper__v" aria-live="polite">
        {value}
        {unit ? ' ' + unit : ''}
      </output>
      <button
        type="button"
        className="vcs-stepper__b"
        onClick={() => set(value + step)}
        disabled={value >= max}
        aria-label="More"
      >
        <Icon name="plus" />
      </button>
    </div>
  )
}
