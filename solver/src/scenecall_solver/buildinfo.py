"""Build metadata injected at image build time (CI sets these environment variables)."""

from __future__ import annotations

import os
from importlib.metadata import PackageNotFoundError, version

from ._version import __version__


def _ortools_version() -> str:
    try:
        return version("ortools")
    except PackageNotFoundError:  # pragma: no cover
        return "unknown"


def build_info() -> dict[str, str]:
    build = os.environ.get("SCENECALL_BUILD_NUMBER", "dev")
    commit = os.environ.get("SCENECALL_COMMIT", "unknown")
    return {
        "name": "scenecall-solver",
        "version": __version__,
        "build": build,
        "commit": commit,
        "full_version": f"{__version__}+build.{build}"
        + (f".{commit[:7]}" if commit != "unknown" else ""),
        "ortools": _ortools_version(),
    }
