'use client'

import { cn } from '@/lib/utils'
import { Field } from '@/components/ui/ui'
import { SegmentedControl } from '@/components/ui/segmented-control'
import type {
  VehicleFieldDescriptor,
  VehicleFieldName,
} from '@/features/vehiculos/lib/form-fields'
import { InlineError } from './inline-error'
import type { VehicleFormDefaults } from './types'

const WARN_CLASS = 'border-orange-400 dark:border-orange-600'
const RUST_CLASS = 'border-(--color-rust)'

/**
 * Renderiza un campo declarativo (identidad/técnicos/daños) reproduciendo el
 * markup exacto del formulario: clase input/select con resaltado de error/warn,
 * limpieza en onChange y <InlineError> opcional.
 */
export function FormField({
  descriptor,
  defaults,
  fieldErrors,
  warnedFields,
  onClear,
}: {
  descriptor: VehicleFieldDescriptor
  defaults: VehicleFormDefaults
  fieldErrors: Record<string, string>
  warnedFields: Set<string>
  onClear: (key: VehicleFieldName) => () => void
}) {
  const {
    name,
    label,
    kind,
    placeholder,
    options,
    warn,
    warnStyle,
    clear,
    error,
    emptyDefault,
    min,
    step,
  } = descriptor

  const isWarned = warnedFields.has(name)
  const onChange = clear ? onClear(name) : undefined

  if (kind === 'segmented') {
    return (
      <Field label={label}>
        <SegmentedControl
          name={name}
          defaultValue={defaults[name] ?? ''}
          options={options ?? []}
          size="sm"
          {...(onChange ? { onChange } : {})}
          {...(emptyDefault ? { inactiveValue: '' } : {})}
          {...(warn && isWarned
            ? { className: 'border-orange-400 dark:border-orange-600' }
            : {})}
        />
      </Field>
    )
  }

  if (kind === 'select') {
    return (
      <Field label={label}>
        <select
          name={name}
          defaultValue={emptyDefault ? (defaults[name] ?? '') : defaults[name]}
          className={cn('select', isWarned ? WARN_CLASS : '')}
          onChange={onChange}
        >
          {options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </Field>
    )
  }

  const className = warn
    ? warnStyle === 'select'
      ? cn('select', isWarned ? WARN_CLASS : '')
      : cn('input', fieldErrors[name] ? RUST_CLASS : isWarned ? WARN_CLASS : '')
    : 'input'

  return (
    <Field label={label}>
      <input
        name={name}
        type={kind === 'number' ? 'number' : undefined}
        min={min}
        step={step}
        defaultValue={defaults[name]}
        placeholder={placeholder}
        className={className}
        onChange={onChange}
      />
      {error && <InlineError message={fieldErrors[name]} />}
    </Field>
  )
}
