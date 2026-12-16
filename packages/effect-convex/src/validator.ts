import {
  v,
  type GenericId,
  type GenericValidator,
  type PropertyValidators,
  type Validator,
} from 'convex/values'
import { Schema, SchemaAST } from 'effect'

const ID_ANNOTATION = 'aohys/convex-document-id'
const BYTES_ANNOTATION = 'aohys/convex-bytes'
const INT64_ANNOTATION = 'aohys/convex-int64'

const INT64_MIN = -(2n ** 63n)
const INT64_MAX = 2n ** 63n - 1n

export function ConvexId<TableName extends string>(tableName: TableName) {
  return Schema.declare(
    (input: unknown): input is GenericId<TableName> => typeof input === 'string',
    { [ID_ANNOTATION]: tableName, identifier: `ConvexId<${tableName}>` }
  )
}

export const ConvexBytes = Schema.declare(
  (input: unknown): input is ArrayBuffer => input instanceof ArrayBuffer,
  { [BYTES_ANNOTATION]: true, identifier: 'ConvexBytes' }
)

export const ConvexInt64 = Schema.BigInt.check(
  Schema.isBetweenBigInt({ minimum: INT64_MIN, maximum: INT64_MAX })
).annotate({ [INT64_ANNOTATION]: true, identifier: 'ConvexInt64' })

function readAnnotation(ast: SchemaAST.AST, key: string): unknown {
  return ast.annotations?.[key] ?? SchemaAST.resolve(ast)?.[key]
}

function readDocumentIdTable(ast: SchemaAST.AST): string | undefined {
  const table = readAnnotation(ast, ID_ANNOTATION)
  return typeof table === 'string' ? table : undefined
}

function isBytesDeclaration(ast: SchemaAST.AST): boolean {
  return readAnnotation(ast, BYTES_ANNOTATION) === true
}

function isBoundedInt64(ast: SchemaAST.AST): boolean {
  return readAnnotation(ast, INT64_ANNOTATION) === true
}

export class UnsupportedSchemaError extends Schema.TaggedError<UnsupportedSchemaError>()(
  'UnsupportedSchemaError',
  { path: Schema.String, message: Schema.String }
) {}

function unsupported(path: string, reason: string): never {
  throw new UnsupportedSchemaError({
    path,
    message: `No Convex validator for ${path}: ${reason}`,
  })
}

function convertUnion(ast: SchemaAST.Union, path: string): GenericValidator {
  const members = ast.types.map((member, index) => {
    if (member['_tag'] === 'Undefined') {
      return unsupported(
        `${path}|${index}`,
        'undefined is not a Convex value; use Schema.optionalKey for an optional field'
      )
    }
    return convertNode(member, `${path}|${index}`)
  })
  const [first, ...rest] = members
  if (first === undefined) return unsupported(path, 'an empty union')
  return rest.length === 0 ? first : v.union(first, ...rest)
}

function convertArrays(ast: SchemaAST.Arrays, path: string): GenericValidator {
  const [element, ...extra] = ast.rest
  if (ast.elements.length > 0 || element === undefined || extra.length > 0) {
    return unsupported(path, 'tuples are not supported; use Schema.Array')
  }
  return v.array(convertNode(element, `${path}[]`))
}

function convertObjects(ast: SchemaAST.Objects, path: string): GenericValidator {
  const [index, ...extraIndexes] = ast.indexSignatures
  if (index !== undefined) {
    if (extraIndexes.length > 0 || ast.propertySignatures.length > 0) {
      return unsupported(
        path,
        'a record cannot combine several key types or fixed fields'
      )
    }
    if (index.parameter['_tag'] !== 'String') {
      return unsupported(path, 'only string-keyed records are supported')
    }
    return v.record(v.string(), convertNode(index.type, `${path}{}`))
  }
  return v.object(convertFields(ast, path))
}

function convertFields(
  ast: SchemaAST.Objects,
  path: string
): PropertyValidators {
  const fields: Record<string, GenericValidator> = {}
  for (const property of ast.propertySignatures) {
    if (typeof property.name !== 'string') {
      return unsupported(path, 'only string field names are supported')
    }
    const fieldPath = `${path}.${property.name}`
    const validator = convertNode(property.type, fieldPath)
    fields[property.name] = SchemaAST.isOptional(property.type)
      ? v.optional(validator)
      : validator
  }
  return fields
}

function convertDeclaration(
  ast: SchemaAST.Declaration,
  path: string
): GenericValidator {
  const table = readDocumentIdTable(ast)
  if (table !== undefined) return v.id(table)
  if (isBytesDeclaration(ast)) return v.bytes()
  return unsupported(
    path,
    'only ConvexId(table) and ConvexBytes declarations are supported'
  )
}

function convertNode(ast: SchemaAST.AST, path: string): GenericValidator {
  switch (ast['_tag']) {
    case 'String':
      return v.string()
    case 'Number':
      return v.number()
    case 'Boolean':
      return v.boolean()
    case 'Null':
      return v.null()
    case 'BigInt':
      return isBoundedInt64(ast)
        ? v.int64()
        : unsupported(path, 'an unbounded bigint; use ConvexInt64')
    case 'Literal':
      return v.literal(ast.literal)
    case 'Union':
      return convertUnion(ast, path)
    case 'Arrays':
      return convertArrays(ast, path)
    case 'Objects':
      return convertObjects(ast, path)
    case 'Declaration':
      return convertDeclaration(ast, path)
    case 'Suspend':
      return unsupported(path, 'suspended (recursive) schemas')
    default:
      return unsupported(path, `${ast['_tag']} has no Convex counterpart`)
  }
}

function rootPath(ast: SchemaAST.AST, fallback: string): string {
  return SchemaAST.resolveIdentifier(ast) ?? fallback
}

export function convexValidator<S extends Schema.Top>(
  schema: S,
  label: string
): Validator<S['Encoded'], 'required', string> {
  const encoded = SchemaAST.toEncoded(schema.ast)
  return convertNode(encoded, rootPath(schema.ast, label))
}

type DeepMutable<T> =
  T extends string | number | boolean | bigint | null | undefined | ArrayBuffer
    ? T
    : T extends ReadonlyArray<infer U>
      ? Array<DeepMutable<U>>
      : T extends Record<string, unknown>
        ? { -readonly [K in keyof T]: DeepMutable<T[K]> }
        : T

type FieldValidator<F> =
  F extends Schema.optionalKey<infer Inner extends Schema.Top>
    ? Validator<DeepMutable<Inner['Encoded']>, 'optional', string>
    : F extends Schema.Top
      ? Validator<DeepMutable<F['Encoded']>, 'required', string>
      : never

export type ConvexFields<Fields extends Schema.Struct.Fields> = {
  [K in keyof Fields]: FieldValidator<Fields[K]>
}

export function convexFields<Fields extends Schema.Struct.Fields>(
  schema: Schema.Struct<Fields>,
  label: string
): ConvexFields<Fields> {
  const encoded = SchemaAST.toEncoded(schema.ast)
  if (encoded['_tag'] !== 'Objects') {
    return unsupported(label, `expected a struct, got ${encoded['_tag']}`)
  }
  return convertFields(encoded, rootPath(schema.ast, label)) as ConvexFields<Fields>
}

export function objectValidator(validator: GenericValidator, path: string) {
  if (validator.kind !== 'object') {
    return unsupported(path, `expected an object, got ${validator.kind}`)
  }
  return validator
}
