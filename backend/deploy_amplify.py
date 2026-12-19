"""Deploy static Next.js export (frontend/out) to AWS Amplify Hosting in ap-south-1."""

from __future__ import annotations

import io
import json
import sys
import time
import zipfile
from pathlib import Path

import boto3
import requests
from botocore.exceptions import ClientError

REGION = "ap-south-1"
APP_NAME = "warmhands-blanket-run"
BRANCH_NAME = "main"


def zip_directory(out_dir: Path) -> bytes:
    """Create an in-memory zip archive with files rooted at archive top-level."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in out_dir.rglob("*"):
            if file_path.is_file():
                rel = file_path.relative_to(out_dir).as_posix()
                zf.write(file_path, arcname=rel)
    return buf.getvalue()


def deploy_amplify() -> str:
    """Create/reuse Amplify app and deploy frontend/out via manual zip deployment."""
    root_dir = Path(__file__).resolve().parent.parent
    out_dir = root_dir / "frontend" / "out"
    if not out_dir.exists() or not (out_dir / "index.html").exists():
        raise FileNotFoundError(
            f"Static export directory missing or empty: {out_dir}. Run `npm run build` first."
        )

    amplify = boto3.client("amplify", region_name=REGION)

    custom_rules = [
        {"source": "/outreach", "target": "/outreach/index.html", "status": "200"},
        {"source": "/intake", "target": "/intake/index.html", "status": "200"},
        {"source": "/race-lab", "target": "/race-lab/index.html", "status": "200"},
        {"source": "/dispatch", "target": "/dispatch/index.html", "status": "200"},
        {"source": "/handoff", "target": "/handoff/index.html", "status": "200"},
    ]

    apps = amplify.list_apps().get("apps", [])
    existing = next((a for a in apps if a.get("name") == APP_NAME), None)
    if existing:
        app_id = existing["appId"]
        default_domain = existing["defaultDomain"]
        amplify.update_app(appId=app_id, customRules=custom_rules)
        print(f"Amplify app exists: {app_id} ({default_domain})")
    else:
        resp = amplify.create_app(
            name=APP_NAME,
            description="WarmHands (Blanket Run) civic-tech winter logistics command center",
            platform="WEB",
            customRules=custom_rules,
        )
        app_id = resp["app"]["appId"]
        default_domain = resp["app"]["defaultDomain"]
        print(f"Created Amplify app: {app_id} ({default_domain})")

    branches = amplify.list_branches(appId=app_id).get("branches", [])
    if not any(b.get("branchName") == BRANCH_NAME for b in branches):
        amplify.create_branch(
            appId=app_id,
            branchName=BRANCH_NAME,
            stage="PRODUCTION",
            enableAutoBuild=False,
        )
        print(f"Created Amplify branch: {BRANCH_NAME}")

    zip_bytes = zip_directory(out_dir)
    print(f"Packaged frontend/out ({len(zip_bytes)} bytes)")

    dep = amplify.create_deployment(appId=app_id, branchName=BRANCH_NAME)
    job_id = dep["jobId"]
    upload_url = dep["zipUploadUrl"]

    put_resp = requests.put(upload_url, data=zip_bytes, timeout=60)
    put_resp.raise_for_status()
    print(f"Uploaded zip bundle for job {job_id}")

    amplify.start_deployment(appId=app_id, branchName=BRANCH_NAME, jobId=job_id)

    for _ in range(40):
        job = amplify.get_job(appId=app_id, branchName=BRANCH_NAME, jobId=job_id)["job"]
        status = job["summary"]["status"]
        if status == "SUCCEED":
            break
        if status in ("FAILED", "CANCELLED"):
            raise RuntimeError(f"Amplify deployment {job_id} ended with status {status}")
        time.sleep(3)
    else:
        raise TimeoutError(f"Timed out waiting for Amplify job {job_id}")

    live_url = f"https://{BRANCH_NAME}.{default_domain}"
    outputs_path = Path(__file__).resolve().parent / "deploy_outputs.json"
    if outputs_path.exists():
        data = json.loads(outputs_path.read_text(encoding="utf-8"))
        data["amplifyAppId"] = app_id
        data["amplifyUrl"] = live_url
        outputs_path.write_text(json.dumps(data, indent=2), encoding="utf-8")

    print(f"AMPLIFY DEPLOY SUCCEEDED: {live_url}")
    return live_url


def main() -> int:
    try:
        deploy_amplify()
        return 0
    except (ClientError, Exception) as exc:
        print(f"Deploy error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
