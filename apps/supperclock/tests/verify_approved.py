"""Verify this App against the exact runtime blobs from its approved proposal."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile


REVISION = "40393ae0b3678ed39435542f184b6b4c48c08ea4"
APP = Path(__file__).resolve().parents[1]
REPO = APP.parents[1]


def git(*args, data=None):
    return subprocess.run(
        ["git", *args], cwd=REPO, input=data, capture_output=True, check=True
    ).stdout


def extract_runtime(destination):
    listing = git("ls-tree", "-rz", REVISION, "--", "runtime", "apps.registry.json")
    records = [row.split(b"\t", 1) for row in listing.split(b"\0") if row]
    blobs = [meta.split()[2] for meta, _ in records]
    batch = git("cat-file", "--batch", data=b"\n".join(blobs) + b"\n")
    offset = 0
    for expected, (_, name) in zip(blobs, records):
        header_end = batch.index(b"\n", offset)
        digest, kind, length = batch[offset:header_end].split()
        start = header_end + 1
        end = start + int(length)
        content = batch[start:end]
        computed = hashlib.sha1(b"blob " + length + b"\0" + content).hexdigest().encode()
        if digest != expected or computed != expected or kind != b"blob":
            raise ValueError(f"Incorrect Git object for {name!r}")
        file = destination / name.decode()
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(content)
        offset = end + 1
    return sum(name.startswith(b"runtime/") for _, name in records)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-report", action="store_true")
    options = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="supperclock-approved-") as temporary:
        root = Path(temporary)
        count = extract_runtime(root)
        app = root / "apps" / APP.name
        shutil.copytree(APP, app)
        process = subprocess.run(
            ["node", "runtime/cli.cjs", "verify", "--app", f"apps/{APP.name}"],
            cwd=root, capture_output=True, text=True, encoding="utf-8",
        )
        if process.returncode:
            raise RuntimeError(process.stdout + process.stderr)
        result = json.loads(process.stdout)
        report = {
            "app": result["app_id"],
            "approvedCommit": REVISION,
            "runtimeGitTree": git("rev-parse", f"{REVISION}:runtime").decode().strip(),
            "runtimeBlobsVerified": count,
            "runtimeVersion": result["runtime_version"],
            "coreApiVersion": result["core_api_version"],
            "node": result["node"],
            "command": f"node runtime/cli.cjs verify --app apps/{APP.name}",
            "reproduce": "python apps/supperclock/tests/verify_approved.py",
            "passed": result["passed"],
            "checks": [check["name"] for check in result["checks"] if check["status"] == "passed"],
            "stages": [{key: stage.get(key) for key in ("name", "status", "exit_code")}
                       for stage in result["stages"]],
        }
    serialized = json.dumps(report, indent=2) + "\n"
    if options.write_report:
        (APP / "evidence" / "runtime-approved.json").write_bytes(serialized.encode())
    print(serialized, end="")


if __name__ == "__main__":
    main()
