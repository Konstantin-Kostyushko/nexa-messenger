export {}

// @ts-expect-error strictNullChecks must reject null here.
const label: string = null

// @ts-expect-error noImplicitAny must reject an untyped parameter.
function identity(value) {
  return value
}
export { label, identity }
