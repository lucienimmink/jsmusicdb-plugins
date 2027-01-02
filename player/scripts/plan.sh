#!/usr/bin/env bash
# Says what .github/workflows/player.yml has to do, as outputs for its jobs:
# which systems to test, and which to build.
#
#   player@0.1.0          releases that version for every system
#   player@0.1.1-windows  for that one alone: also -linux and -macos
#
# One system alone only gets fixes: a new minor or major version has what is
# new, and that is for all of them.
#
# A push to main is tested on Linux and Windows, unless a tag tests it: that of
# this commit, or the one that is still to come for a new version.
set -euo pipefail

version=$(sed -n 's/^version = "\(.*\)"/\1/p' player/Cargo.toml)
all='linux windows macos'
test='linux windows'
build=''

case "$GITHUB_EVENT_NAME:$GITHUB_REF" in
  workflow_dispatch:*) test=$all build=$all ;;
  push:refs/tags/*)
    tag=${GITHUB_REF#refs/tags/}
    case "$tag" in
      "player@$version") build=$all ;;
      "player@$version"-linux | "player@$version"-windows | "player@$version"-macos)
        if [[ "$version" == *.0 ]]; then
          echo "::error::$version is a minor or major version: that is for every system, as player@$version."
          exit 1
        fi
        build=${tag##*-}
        ;;
      *)
        echo "::error::$tag is not player@$version, or that with -linux, -windows or -macos."
        exit 1
        ;;
    esac
    test=$build
    ;;
  push:*)
    tags=$(git ls-remote --tags origin "player@$version" "player@$version-*")
    if [ -z "$tags" ]; then
      echo "::notice::Version $version has no tag yet: that one tests it."
      test=''
    elif [[ "$tags" == *"$GITHUB_SHA"* ]]; then
      echo '::notice::The tag of this commit tests it.'
      test=''
    fi
    ;;
esac

printf 'test=%s\nbuild=%s\n' "$test" "$build" | tee -a "$GITHUB_OUTPUT"
