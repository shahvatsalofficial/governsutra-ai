# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Vatsal Shah
# ClusterFuzzLite build image for GovernSutra AI fuzz targets.
# Pin the base image by digest so Scorecard Pinned-Dependencies stays honest.
FROM gcr.io/oss-fuzz-base/base-builder-javascript@sha256:61f1f4753b119b9d45c35f09f857a464a1c1ad9c6489d86f46e03775e1acef6b

COPY . $SRC/governsutra-ai
WORKDIR $SRC/governsutra-ai
COPY .clusterfuzzlite/build.sh $SRC/build.sh
