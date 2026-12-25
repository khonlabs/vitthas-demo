import type { ArgumentMetadata, PipeTransform } from '@nestjs/common'
import { context, createContextKey, trace } from '@opentelemetry/api'
import { type AnyFunction, safely, wrapFunction } from '@vitthas/sdk'
import { FW } from '@vitthas/semantics'

/** An error of `class-validator`, which has the value too, but that never leaves the app */
type FieldError = { property?: string; constraints?: Record<string, string>; children?: FieldError[] }

/** Enough to see what is wrong, even when every item of a long list is */
const MAX_FIELDS = 20

/** The rule that a field the class does not declare breaks. Its name comes from the caller. */
const UNDECLARED = 'whitelistValidation'

/** Positions in a list and keys of a Map are not names of fields */
const isFieldName = (property: string) => /^[A-Za-z_]\w*$/.test(property)

function* brokenRules(errors: FieldError[], path: string): Generator<string> {
  for (const { property = '', constraints = {}, children = [] } of errors) {
    const rules = Object.keys(constraints)
    if (rules.includes(UNDECLARED)) {
      yield `${path}: undeclared field`
      continue
    }
    const field = `${path}.${isFieldName(property) ? property : '*'}`
    if (rules.length) yield `${field}: ${rules.join(', ')}`
    yield* brokenRules(children, field)
  }
}

const isFieldErrors = (value: unknown): value is FieldError[] =>
  Array.isArray(value) && value.length > 0 && value.every((error) => error?.constraints || error?.children)

/** The part of the request that the pipe is checking. One pipe can check several at the same time. */
const ARGUMENT = createContextKey('vitthas.argument')

function describeInvalid(errors: unknown) {
  if (!isFieldErrors(errors)) return
  const active = context.active()
  const fields = new Set(brokenRules(errors, String(active.getValue(ARGUMENT))))
  trace.getSpan(active)?.setAttribute(FW.invalid, [...fields].slice(0, MAX_FIELDS).join('\n'))
}

/** `ValidationPipe` hands the broken rules to `exceptionFactory` to make the error, whether that is its own or the app's */
export function validate(pipe: PipeTransform, value: unknown, metadata: ArgumentMetadata) {
  const factory = Object.getOwnPropertyDescriptor(pipe, 'exceptionFactory')
  if (!factory?.writable || typeof factory.value !== 'function') return pipe.transform(value, metadata)
  const traced = wrapFunction(factory.value as AnyFunction, (call, [errors]) => {
    safely(() => describeInvalid(errors))
    return call()
  })
  if (traced !== factory.value) Object.assign(pipe, { exceptionFactory: traced })
  const argument = [metadata.type, metadata.data].filter(Boolean).join('.')
  return context.with(context.active().setValue(ARGUMENT, argument), () => pipe.transform(value, metadata))
}
