// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// ClusterFuzzLite / Jazzer.js target: hostile bytes through validate, rules and risk.
'use strict';

let validateSystem;
let evaluateRules;
let computeRisk;

async function load() {
  if (validateSystem) return;
  const model = await import('../packages/core/model.mjs');
  const policy = await import('../packages/core/policy.mjs');
  validateSystem = model.validateSystem;
  evaluateRules = policy.evaluateRules;
  computeRisk = model.computeRisk;
}

module.exports.fuzz = async function fuzz(data) {
  await load();
  let parsed;
  try {
    parsed = JSON.parse(Buffer.from(data).toString('utf8'));
  } catch {
    return;
  }
  const errors = validateSystem(parsed);
  if (!Array.isArray(errors)) throw new Error('validateSystem must return an array');
  if (errors.length) return;
  const evaluated = evaluateRules(parsed, []);
  if (!evaluated || !Array.isArray(evaluated.rules)) throw new Error('evaluateRules must return rules');
  const allowed = new Set(['pass', 'fail', 'unknown', 'not-applicable', 'exception-approved']);
  for (const rule of evaluated.rules) {
    if (!allowed.has(rule.status)) throw new Error('rule status is not a known value');
  }
  const risk = computeRisk(parsed);
  if (!Number.isFinite(risk.score) || risk.score < 0 || risk.score > 100) {
    throw new Error('risk score out of range');
  }
};
