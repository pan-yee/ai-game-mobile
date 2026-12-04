import { err, ok, type Result } from "./result.js";

const entityIdBrand: unique symbol = Symbol("EntityId");
const pathIdBrand: unique symbol = Symbol("PathId");

export type EntityId = string & { readonly [entityIdBrand]: "EntityId" };
export type PathId = string & { readonly [pathIdBrand]: "PathId" };

export type IdentifierKind = "entity" | "path";

export type IdentifierError =
  | {
      readonly code: "identifier-empty";
      readonly kind: IdentifierKind;
    }
  | {
      readonly code: "identifier-too-long";
      readonly kind: IdentifierKind;
      readonly maximumLength: number;
      readonly actualLength: number;
    }
  | {
      readonly code: "identifier-has-surrounding-whitespace";
      readonly kind: IdentifierKind;
    }
  | {
      readonly code: "identifier-has-control-character";
      readonly kind: IdentifierKind;
    };

const MAXIMUM_IDENTIFIER_LENGTH = 128;
const CONTROL_CHARACTER = /[\u0000-\u001f\u007f]/u;

function validateIdentifier(
  value: string,
  kind: IdentifierKind,
): Result<string, IdentifierError> {
  if (value.length === 0) {
    return err({ code: "identifier-empty", kind });
  }

  if (value.length > MAXIMUM_IDENTIFIER_LENGTH) {
    return err({
      code: "identifier-too-long",
      kind,
      maximumLength: MAXIMUM_IDENTIFIER_LENGTH,
      actualLength: value.length,
    });
  }

  if (value.trim() !== value) {
    return err({ code: "identifier-has-surrounding-whitespace", kind });
  }

  if (CONTROL_CHARACTER.test(value)) {
    return err({ code: "identifier-has-control-character", kind });
  }

  return ok(value);
}

export function createEntityId(
  value: string,
): Result<EntityId, IdentifierError> {
  const validated = validateIdentifier(value, "entity");
  if (!validated.ok) {
    return validated;
  }

  // The brand is introduced only after all EntityId invariants are checked.
  return ok(validated.value as EntityId);
}

export function createPathId(value: string): Result<PathId, IdentifierError> {
  const validated = validateIdentifier(value, "path");
  if (!validated.ok) {
    return validated;
  }

  // The brand is introduced only after all PathId invariants are checked.
  return ok(validated.value as PathId);
}
