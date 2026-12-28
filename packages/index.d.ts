// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah

export const VERSION: string;
export const SCHEMA_VERSION: string;
export const WORKSPACE: string;

export interface Assessment {
  schema: 'governsutra.assessment.v2';
  systemId: string;
  systemName: string;
  generatedAt: string;
  toolVersion: string;
  rules: unknown[];
  findings: unknown[];
  risk: Record<string, unknown>;
  decision: 'HUMAN_REVIEW_REQUIRED';
  disclaimer: string;
}

export function ensureWorkspace(root?: string): Record<string, unknown>;
export function registerSystem(root: string, input: Record<string, unknown>, actor?: string): Record<string, unknown>;
export function listSystems(root?: string): unknown[];
export function assessSystem(root: string, id: string, at?: number): Assessment;
export function scanRepository(repo: string): Record<string, unknown>;
export function verifySeal(report: Record<string, unknown>): { sealValid: boolean };
