#!/usr/bin/env bash
# Releases what is in the folder files, for one system. It runs on GitHub, with
# the tag in TAG:
#
#   player/scripts/release.sh linux
#
# There are two releases: one of this version, and "player" with the newest one,
# for links that stay. Each system comes when it is done, in any order.
# Without a system, it adds player.json: what players up to 0.9 look for, on
# Linux and Windows. That one needs the downloads for both.
set -euo pipefail

system=${1:-}
version=${TAG#player@}
# a tag for one system: the release goes without, where players look for it
version=${version%-"$system"}
json=player${system:+-$system}.json
test "$version" = "$(sed -n 's/^version = "\(.*\)"/\1/p' player/Cargo.toml)"

node player/scripts/manifest.mjs files "$version" $system
add=("files/$json")
if [ "$system" ]; then
  (cd files && sha256sum -- jsmusicdb-player-* > "SHA256SUMS-$system.txt")
  # what a player reads last: by then the rest is there
  add=(files/jsmusicdb-player-* "files/SHA256SUMS-$system.txt" "${add[@]}")
fi

page="$GITHUB_SERVER_URL/$GH_REPO/tree/main/player"
notes="Plays JSMusicDB on a DAC. [How to start it]($page)"
there() { gh release view "$1" > /dev/null 2>&1; }
release() {
  # Never the latest: the downloads of the plugins are. Another system can make
  # it at the same moment. Its tag goes on main, not on this commit: the token
  # may not tag a commit whose workflows differ from those on main.
  there "$1" ||
    gh release create "$1" --title "$2" --notes "$notes" --latest=false ||
    { sleep 5 && there "$1"; }
  for file in "${add[@]}"; do gh release upload "$1" "$file" --clobber; done
}

release "player@$version" "Player $version"

# a newer version can be out by now: that one stays
newest=$(gh release download player --pattern "$json" --output - | jq -r .version) || newest=
if [ "$(printf '%s\n' "$newest" "$version" | sort -V | tail -n 1)" != "$version" ]; then
  echo "::warning::Version $newest is out: the newest downloads stay as they are."
  exit
fi
release player 'The player to download'
gh release edit player --notes "The newest version for each system. $notes" --latest=false

# its tag goes along, for the source next to the downloads; those are there by
# now, so a refusal (see above) does not fail the release
gh api --silent -X PATCH "repos/$GH_REPO/git/refs/tags/player" \
  -f sha="$GITHUB_SHA" -F force=true ||
  echo "::warning::The tag player could not be moved to $GITHUB_SHA."
