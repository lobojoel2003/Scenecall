#!/usr/bin/env bash
# Scenecall versioning. VERSION at the repository root is the source of truth; the web app's
# package.json and the solver's _version.py must always match it.
#
#   scripts/version.sh check            # all versions agree
#   scripts/version.sh check v0.1.0     # ...and the tag matches
#   scripts/version.sh bump patch       # 0.1.0 -> 0.1.1 (also minor, major, or an explicit X.Y.Z)
#   scripts/version.sh current          # print the version
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
semver='^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$'

current() { tr -d ' \n' < "$root/VERSION"; }
web_version() { node -p "require('$root/apps/web/package.json').version"; }
solver_version() { sed -nE 's/^__version__ = "([^"]+)"/\1/p' "$root/solver/src/scenecall_solver/_version.py"; }

check() {
	local v web solver ok=1
	v="$(current)"; web="$(web_version)"; solver="$(solver_version)"
	[[ "$v" =~ $semver ]] || { echo "VERSION '$v' is not semantic (X.Y.Z)"; ok=0; }
	[[ "$web" == "$v" ]] || { echo "apps/web/package.json is $web, VERSION is $v"; ok=0; }
	[[ "$solver" == "$v" ]] || { echo "solver _version.py is $solver, VERSION is $v"; ok=0; }
	if [[ $# -gt 0 && -n "$1" ]]; then
		[[ "$1" == "v$v" ]] || { echo "tag $1 does not match VERSION v$v"; ok=0; }
	fi
	[[ $ok == 1 ]] && echo "version $v OK" || exit 1
}

bump() {
	local v next major minor patch
	v="$(current)"
	IFS=. read -r major minor patch <<< "${v%%-*}"
	case "${1:-}" in
		major) next="$((major + 1)).0.0" ;;
		minor) next="$major.$((minor + 1)).0" ;;
		patch) next="$major.$minor.$((patch + 1))" ;;
		*) [[ "${1:-}" =~ $semver ]] || { echo "usage: $0 bump major|minor|patch|X.Y.Z"; exit 2; }; next="$1" ;;
	esac
	echo "$next" > "$root/VERSION"
	(cd "$root/apps/web" && npm version "$next" --no-git-tag-version --allow-same-version > /dev/null)
	sed -i.bak -E "s/^__version__ = \".*\"/__version__ = \"$next\"/" "$root/solver/src/scenecall_solver/_version.py"
	rm -f "$root/solver/src/scenecall_solver/_version.py.bak"
	echo "$v -> $next. Add a '## [$next]' section to CHANGELOG.md, commit, then tag v$next."
}

case "${1:-check}" in
	check) shift || true; check "${1:-}" ;;
	bump) bump "${2:-}" ;;
	current) current ;;
	*) echo "usage: $0 check [tag] | bump major|minor|patch|X.Y.Z | current"; exit 2 ;;
esac
