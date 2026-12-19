// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// Minimal JSON Schema checker for shipped schemas. Zero dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function loadSchema(name) {
  const p = path.join(PKG_ROOT, 'schemas', name);
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

export function validateAgainstSchema(value, schema, pointer = '') {
  const errors = [];
  if (!schema || typeof schema !== 'object') return errors;
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.includes(typeOf(value))) errors.push(`${pointer || '/'}: expected ${types.join('|')}, got ${typeOf(value)}`);
  }
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${pointer || '/'}: value not in enum`);
  if (schema.const !== undefined && value !== schema.const) errors.push(`${pointer || '/'}: expected const ${JSON.stringify(schema.const)}`);
  if (schema.pattern && typeof value === 'string' && !new RegExp(schema.pattern).test(value)) errors.push(`${pointer || '/'}: does not match pattern`);
  if (schema.minLength != null && typeof value === 'string' && value.length < schema.minLength) errors.push(`${pointer || '/'}: shorter than minLength`);
  if (schema.required && value && typeof value === 'object' && !Array.isArray(value)) {
    for (const k of schema.required) if (!(k in value)) errors.push(`${pointer}/${k}: required`);
  }
  if (schema.properties && value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [k, sub] of Object.entries(schema.properties)) {
      if (k in value) errors.push(...validateAgainstSchema(value[k], sub, `${pointer}/${k}`));
    }
    if (schema.additionalProperties === false) {
      for (const k of Object.keys(value)) {
        if (!(k in schema.properties)) errors.push(`${pointer}/${k}: additional property`);
      }
    }
  }
  if (schema.items && Array.isArray(value)) {
    value.forEach((item, i) => errors.push(...validateAgainstSchema(item, schema.items, `${pointer}/${i}`)));
  }
  return errors;
}

export function validateSystemSchema(system) {
  return validateAgainstSchema(system, loadSchema('system.schema.json'));
}
