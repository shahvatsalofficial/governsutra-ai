// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// isolateIntelCache copies schema-checked JSON primitives into new objects.
// The return value is a local cache record, not the HTTP response body.

import javascript
import semmle.javascript.security.dataflow.HttpToFileAccessCustomizations

private class IsolateIntelCacheSanitizer extends HttpToFileAccess::Sanitizer {
  IsolateIntelCacheSanitizer() {
    exists(DataFlow::CallNode call |
      call.getCalleeName() = "isolateIntelCache" and
      this = call
    )
  }
}
