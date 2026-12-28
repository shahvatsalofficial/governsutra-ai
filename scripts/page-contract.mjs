#!/usr/bin/env node
// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah

export function pageProblems({ scrollWidth, viewport, h1Count }) {
  const errors = [];
  if (h1Count !== 1) errors.push(`h1 count ${h1Count}`);
  if (typeof scrollWidth === 'number' && typeof viewport === 'number' && scrollWidth > viewport + 1) {
    errors.push('overflow');
  }
  return errors;
}
