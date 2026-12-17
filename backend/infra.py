"""Provision live AWS infrastructure in ap-south-1 for WarmHands (Blanket Run)."""

from __future__ import annotations

import argparse
import io
import json
import os
import sys
import time
import zipfile
from pathlib import Path

import boto3
from botocore.exceptions import ClientError

REGION = "ap-south-1"
ACCOUNT_ID = "677132534042"
BUCKET_NAME = "warmhands-uploads-677132534042-ap-south-1"
PLEDGES_TABLE = "WarmHands-Pledges"
SHELTERS_TABLE = "WarmHands-Shelters"
DISPATCHES_TABLE = "WarmHands-Dispatches"
AUDIT_TABLE = "WarmHands-Audit"
SNS_TOPIC_NAME = "warmhands-dispatch-alerts"
ROLE_NAME = "WarmHands-Lambda-Role"
LAMBDA_NAME = "warmhands-api"
API_NAME = "warmhands-http-api"


def ensure_s3_bucket(s3_client: boto3.client) -> str:
    """Create the S3 uploads bucket in ap-south-1 and apply CORS configuration."""
    try:
        s3_client.head_bucket(Bucket=BUCKET_NAME)
        print(f"S3 bucket exists: {BUCKET_NAME}")
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code in ("404", "NoSuchBucket"):
            s3_client.create_bucket(
                Bucket=BUCKET_NAME,
                CreateBucketConfiguration={"LocationConstraint": REGION},
            )
            waiter = s3_client.get_waiter("bucket_exists")
            waiter.wait(Bucket=BUCKET_NAME)
            print(f"Created S3 bucket: {BUCKET_NAME}")
        else:
            raise

    s3_client.put_bucket_cors(
        Bucket=BUCKET_NAME,
        CORSConfiguration={
            "CORSRules": [
                {
                    "AllowedHeaders": ["*"],
                    "AllowedMethods": ["PUT", "GET", "POST", "HEAD"],
                    "AllowedOrigins": ["*", "http://localhost:3000"],
                    "ExposeHeaders": ["ETag"],
                    "MaxAgeSeconds": 3600,
                }
            ]
        },
    )
    print("Configured S3 CORS policy.")
    return BUCKET_NAME


def ensure_dynamodb_table(
    ddb_client: boto3.client, table_name: str, pk_name: str
) -> str:
    """Create a PAY_PER_REQUEST DynamoDB table if it does not exist."""
    try:
        desc = ddb_client.describe_table(TableName=table_name)
        arn = desc["Table"]["TableArn"]
        print(f"DynamoDB table exists: {table_name}")
        return arn
    except ddb_client.exceptions.ResourceNotFoundException:
        resp = ddb_client.create_table(
            TableName=table_name,
            AttributeDefinitions=[
                {"AttributeName": pk_name, "AttributeType": "S"}
            ],
            KeySchema=[{"AttributeName": pk_name, "KeyType": "HASH"}],
            BillingMode="PAY_PER_REQUEST",
        )
        waiter = ddb_client.get_waiter("table_exists")
        waiter.wait(TableName=table_name)
        arn = resp["TableDescription"]["TableArn"]
        print(f"Created DynamoDB table: {table_name}")
        return arn


def ensure_sns_topic(sns_client: boto3.client) -> str:
    """Create or return the SNS topic ARN for dispatch alerts."""
    resp = sns_client.create_topic(Name=SNS_TOPIC_NAME)
    topic_arn = resp["TopicArn"]
    print(f"SNS topic ready: {topic_arn}")
    return topic_arn


def ensure_iam_role(
    iam_client: boto3.client,
    sns_topic_arn: str,
    table_arns: list[str],
) -> str:
    """Create or update the dedicated Lambda execution role."""
    trust_policy = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Effect": "Allow",
                "Principal": {"Service": "lambda.amazonaws.com"},
                "Action": "sts:AssumeRole",
            }
        ],
    }

    role_created = False
    try:
        role_resp = iam_client.get_role(RoleName=ROLE_NAME)
        role_arn = role_resp["Role"]["Arn"]
        print(f"IAM role exists: {role_arn}")
    except iam_client.exceptions.NoSuchEntityException:
        role_resp = iam_client.create_role(
            RoleName=ROLE_NAME,
            AssumeRolePolicyDocument=json.dumps(trust_policy),
            Description="Execution role for WarmHands (Blanket Run) Lambda API",
        )
        role_arn = role_resp["Role"]["Arn"]
        role_created = True
        print(f"Created IAM role: {role_arn}")

    iam_client.attach_role_policy(
        RoleName=ROLE_NAME,
        PolicyArn="arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole",
    )

    inline_policy = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Sid": "S3UploadsAccess",
                "Effect": "Allow",
                "Action": ["s3:GetObject", "s3:PutObject"],
                "Resource": f"arn:aws:s3:::{BUCKET_NAME}/*",
            },
            {
                "Sid": "RekognitionVision",
                "Effect": "Allow",
                "Action": ["rekognition:DetectLabels"],
                "Resource": "*",
            },
            {
                "Sid": "DynamoDBTablesAccess",
                "Effect": "Allow",
                "Action": [
                    "dynamodb:GetItem",
                    "dynamodb:PutItem",
                    "dynamodb:UpdateItem",
                    "dynamodb:DeleteItem",
                    "dynamodb:Scan",
                    "dynamodb:Query",
                    "dynamodb:BatchWriteItem",
                    "dynamodb:ConditionCheckItem",
                ],
                "Resource": table_arns,
            },
            {
                "Sid": "SNSPublishAlerts",
                "Effect": "Allow",
                "Action": ["sns:Publish"],
                "Resource": sns_topic_arn,
            },
        ],
    }

    iam_client.put_role_policy(
        RoleName=ROLE_NAME,
        PolicyName="WarmHands-Lambda-Permissions",
        PolicyDocument=json.dumps(inline_policy),
    )
    print("Attached scoped IAM permissions policy.")

    if role_created:
        print("Waiting 10s for IAM role propagation...")
        time.sleep(10)

    return role_arn


def build_lambda_zip(lambda_file: Path) -> bytes:
    """Package lambda_function.py into an in-memory zip archive."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.write(lambda_file, arcname="lambda_function.py")
    return buf.getvalue()


def ensure_lambda(
    lambda_client: boto3.client,
    role_arn: str,
    sns_topic_arn: str,
    lambda_file: Path,
) -> str:
    """Create or update the Python 3.12 Lambda function."""
    zip_bytes = build_lambda_zip(lambda_file)
    env_vars = {
        "AWS_REGION_NAME": REGION,
        "BUCKET_NAME": BUCKET_NAME,
        "PLEDGES_TABLE": PLEDGES_TABLE,
        "SHELTERS_TABLE": SHELTERS_TABLE,
        "DISPATCHES_TABLE": DISPATCHES_TABLE,
        "AUDIT_TABLE": AUDIT_TABLE,
        "SNS_TOPIC_ARN": sns_topic_arn,
    }

    try:
        lambda_client.get_function(FunctionName=LAMBDA_NAME)
        lambda_client.update_function_code(
            FunctionName=LAMBDA_NAME, ZipFile=zip_bytes
        )
        waiter = lambda_client.get_waiter("function_updated_v2")
        waiter.wait(FunctionName=LAMBDA_NAME)
        resp = lambda_client.update_function_configuration(
            FunctionName=LAMBDA_NAME,
            Role=role_arn,
            Runtime="python3.12",
            Handler="lambda_function.lambda_handler",
            Timeout=30,
            MemorySize=1024,
            Environment={"Variables": env_vars},
        )
        waiter.wait(FunctionName=LAMBDA_NAME)
        fn_arn = resp["FunctionArn"]
        print(f"Updated Lambda function: {fn_arn}")
    except lambda_client.exceptions.ResourceNotFoundException:
        for attempt in range(4):
            try:
                resp = lambda_client.create_function(
                    FunctionName=LAMBDA_NAME,
                    Runtime="python3.12",
                    Role=role_arn,
                    Handler="lambda_function.lambda_handler",
                    Code={"ZipFile": zip_bytes},
                    Timeout=30,
                    MemorySize=512,
                    Environment={"Variables": env_vars},
                    Description="WarmHands (Blanket Run) civic-tech logistics API",
                )
                break
            except ClientError as exc:
                if "cannot be assumed" in str(exc) and attempt < 3:
                    time.sleep(5)
                    continue
                raise
        waiter = lambda_client.get_waiter("function_active_v2")
        waiter.wait(FunctionName=LAMBDA_NAME)
        fn_arn = resp["FunctionArn"]
        print(f"Created Lambda function: {fn_arn}")

    return fn_arn


def ensure_http_api(
    apigw_client: boto3.client,
    lambda_client: boto3.client,
    lambda_arn: str,
) -> tuple[str, str]:
    """Create or update HTTP API Gateway v2 with CORS and Lambda routes."""
    apis = apigw_client.get_apis().get("Items", [])
    existing_api = next((a for a in apis if a.get("Name") == API_NAME), None)

    cors_config = {
        "AllowOrigins": ["*"],
        "AllowMethods": ["GET", "POST", "OPTIONS"],
        "AllowHeaders": ["Content-Type", "Authorization", "Idempotency-Key"],
        "MaxAge": 3600,
    }

    if existing_api:
        api_id = existing_api["ApiId"]
        api_endpoint = existing_api["ApiEndpoint"]
        apigw_client.update_api(
            ApiId=api_id,
            CorsConfiguration=cors_config,
        )
        print(f"Updated HTTP API: {api_id} ({api_endpoint})")
    else:
        resp = apigw_client.create_api(
            Name=API_NAME,
            ProtocolType="HTTP",
            CorsConfiguration=cors_config,
            Description="WarmHands (Blanket Run) HTTP API v2",
        )
        api_id = resp["ApiId"]
        api_endpoint = resp["ApiEndpoint"]
        print(f"Created HTTP API: {api_id} ({api_endpoint})")

    integrations = apigw_client.get_integrations(ApiId=api_id).get("Items", [])
    if integrations:
        integration_id = integrations[0]["IntegrationId"]
        apigw_client.update_integration(
            ApiId=api_id,
            IntegrationId=integration_id,
            IntegrationType="AWS_PROXY",
            IntegrationUri=lambda_arn,
            PayloadFormatVersion="2.0",
        )
    else:
        int_resp = apigw_client.create_integration(
            ApiId=api_id,
            IntegrationType="AWS_PROXY",
            IntegrationUri=lambda_arn,
            PayloadFormatVersion="2.0",
        )
        integration_id = int_resp["IntegrationId"]

    desired_routes = [
        "POST /upload-url",
        "POST /pledges",
        "POST /claims",
        "POST /dispatches/action",
        "POST /reset",
        "POST /stress-test",
        "GET /dashboard",
        "GET /audit/verify",
    ]
    existing_routes = {
        r["RouteKey"]
        for r in apigw_client.get_routes(ApiId=api_id).get("Items", [])
    }
    for route_key in desired_routes:
        if route_key not in existing_routes:
            apigw_client.create_route(
                ApiId=api_id,
                RouteKey=route_key,
                Target=f"integrations/{integration_id}",
            )
            print(f"Created route: {route_key}")

    stages = apigw_client.get_stages(ApiId=api_id).get("Items", [])
    if not any(s.get("StageName") == "$default" for s in stages):
        apigw_client.create_stage(
            ApiId=api_id,
            StageName="$default",
            AutoDeploy=True,
        )
        print("Created $default stage with AutoDeploy=True.")

    statement_id = f"AllowAPIGatewayInvoke-{api_id}"
    source_arn = f"arn:aws:execute-api:{REGION}:{ACCOUNT_ID}:{api_id}/*/*"
    try:
        lambda_client.add_permission(
            FunctionName=LAMBDA_NAME,
            StatementId=statement_id,
            Action="lambda:InvokeFunction",
            Principal="apigateway.amazonaws.com",
            SourceArn=source_arn,
        )
        print("Added API Gateway invoke permission to Lambda.")
    except lambda_client.exceptions.ResourceConflictException:
        print("Lambda invoke permission already exists.")

    return api_id, api_endpoint


def provision_all() -> dict[str, str]:
    """Provision all AWS resources and write outputs JSON + frontend/.env.local."""
    session = boto3.Session(region_name=REGION)
    s3_client = session.client("s3")
    ddb_client = session.client("dynamodb")
    sns_client = session.client("sns")
    iam_client = session.client("iam")
    lambda_client = session.client("lambda")
    apigw_client = session.client("apigatewayv2")

    bucket = ensure_s3_bucket(s3_client)
    pledges_arn = ensure_dynamodb_table(ddb_client, PLEDGES_TABLE, "pledgeId")
    shelters_arn = ensure_dynamodb_table(ddb_client, SHELTERS_TABLE, "shelterId")
    dispatches_arn = ensure_dynamodb_table(ddb_client, DISPATCHES_TABLE, "dispatchId")
    audit_arn = ensure_dynamodb_table(ddb_client, AUDIT_TABLE, "auditId")
    sns_topic_arn = ensure_sns_topic(sns_client)
    role_arn = ensure_iam_role(
        iam_client,
        sns_topic_arn=sns_topic_arn,
        table_arns=[pledges_arn, shelters_arn, dispatches_arn, audit_arn],
    )

    backend_dir = Path(__file__).resolve().parent
    lambda_file = backend_dir / "lambda_function.py"
    lambda_arn = ensure_lambda(lambda_client, role_arn, sns_topic_arn, lambda_file)
    api_id, api_endpoint = ensure_http_api(apigw_client, lambda_client, lambda_arn)

    outputs = {
        "region": REGION,
        "accountId": ACCOUNT_ID,
        "bucketName": bucket,
        "pledgesTable": PLEDGES_TABLE,
        "sheltersTable": SHELTERS_TABLE,
        "dispatchesTable": DISPATCHES_TABLE,
        "auditTable": AUDIT_TABLE,
        "snsTopicArn": sns_topic_arn,
        "roleArn": role_arn,
        "lambdaArn": lambda_arn,
        "apiId": api_id,
        "apiUrl": api_endpoint,
    }

    outputs_path = backend_dir / "deploy_outputs.json"
    outputs_path.write_text(json.dumps(outputs, indent=2), encoding="utf-8")
    print(f"Saved deployment outputs to {outputs_path}")

    frontend_dir = backend_dir.parent / "frontend"
    frontend_dir.mkdir(parents=True, exist_ok=True)
    env_path = frontend_dir / ".env.local"
    env_path.write_text(
        f"NEXT_PUBLIC_API_URL={api_endpoint}\n"
        f"NEXT_PUBLIC_AWS_REGION={REGION}\n"
        f"NEXT_PUBLIC_SNS_TOPIC_ARN={sns_topic_arn}\n",
        encoding="utf-8",
    )
    print(f"Wrote {env_path}")

    return outputs


def main() -> int:
    parser = argparse.ArgumentParser(description="Provision WarmHands AWS backend")
    parser.parse_args()
    try:
        outputs = provision_all()
        print("PROVISIONING COMPLETE:")
        print(json.dumps(outputs, indent=2))
        return 0
    except ClientError as exc:
        print(f"AWS Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
