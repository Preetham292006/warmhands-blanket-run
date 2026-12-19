"""Provision live AWS infrastructure in ap-south-1 for WarmHands (Blanket Run) v2.5."""

from __future__ import annotations

import argparse
import io
import json
import secrets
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
SQS_DLQ_NAME = "warmhands-dispatch-dlq"
SQS_QUEUE_NAME = "warmhands-dispatch-queue"
ROLE_NAME = "WarmHands-Lambda-Role"
WORKER_ROLE_NAME = "WarmHands-Worker-Role"
LAMBDA_NAME = "warmhands-api"
WORKER_LAMBDA_NAME = "warmhands-dispatch-worker"
API_NAME = "warmhands-http-api"
ESCALATION_RULE_NAME = "warmhands-escalation-sweep"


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
            AttributeDefinitions=[{"AttributeName": pk_name, "AttributeType": "S"}],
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


def ensure_sqs_queues(
    sqs_client: boto3.client,
) -> tuple[str, str, str, str]:
    """Create DLQ and main SQS queue with redrive policy (maxReceiveCount=3, visibility=10s)."""
    dlq_resp = sqs_client.create_queue(
        QueueName=SQS_DLQ_NAME,
        Attributes={"MessageRetentionPeriod": "1209600"},
    )
    dlq_url = dlq_resp["QueueUrl"]
    dlq_attrs = sqs_client.get_queue_attributes(
        QueueUrl=dlq_url, AttributeNames=["QueueArn"]
    )["Attributes"]
    dlq_arn = dlq_attrs["QueueArn"]
    print(f"SQS DLQ ready: {dlq_arn}")

    redrive_policy = json.dumps(
        {"deadLetterTargetArn": dlq_arn, "maxReceiveCount": "3"}
    )
    q_resp = sqs_client.create_queue(
        QueueName=SQS_QUEUE_NAME,
        Attributes={
            "VisibilityTimeout": "10",
            "RedrivePolicy": redrive_policy,
        },
    )
    q_url = q_resp["QueueUrl"]
    sqs_client.set_queue_attributes(
        QueueUrl=q_url,
        Attributes={
            "VisibilityTimeout": "10",
            "RedrivePolicy": redrive_policy,
        },
    )
    q_attrs = sqs_client.get_queue_attributes(
        QueueUrl=q_url, AttributeNames=["QueueArn"]
    )["Attributes"]
    q_arn = q_attrs["QueueArn"]
    print(f"SQS Main Queue ready: {q_arn}")
    return q_url, q_arn, dlq_url, dlq_arn


def ensure_iam_role(
    iam_client: boto3.client,
    sns_topic_arn: str,
    table_arns: list[str],
    queue_arns: list[str],
) -> str:
    """Create or update the dedicated API Lambda execution role."""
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
                "Sid": "SNSPublishAndSubscribeAlerts",
                "Effect": "Allow",
                "Action": ["sns:Publish", "sns:Subscribe"],
                "Resource": sns_topic_arn,
            },
            {
                "Sid": "PollyAndTranslateAccess",
                "Effect": "Allow",
                "Action": [
                    "polly:SynthesizeSpeech",
                    "translate:TranslateText",
                    "comprehend:DetectDominantLanguage",
                ],
                "Resource": "*",
            },
            {
                "Sid": "SQSDispatchQueueAccess",
                "Effect": "Allow",
                "Action": [
                    "sqs:SendMessage",
                    "sqs:GetQueueAttributes",
                    "sqs:GetQueueUrl",
                    "sqs:PurgeQueue",
                    "sqs:ReceiveMessage",
                    "sqs:DeleteMessage",
                ],
                "Resource": queue_arns,
            },
        ],
    }

    iam_client.put_role_policy(
        RoleName=ROLE_NAME,
        PolicyName="WarmHands-Lambda-Permissions",
        PolicyDocument=json.dumps(inline_policy),
    )
    print("Attached scoped IAM permissions policy to API role.")

    if role_created:
        print("Waiting 10s for IAM role propagation...")
        time.sleep(10)

    return role_arn


def ensure_worker_iam_role(
    iam_client: boto3.client,
    sns_topic_arn: str,
    worker_table_arns: list[str],
    main_queue_arn: str,
) -> str:
    """Create or update least-privilege IAM role for SQS dispatch worker Lambda."""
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
        role_resp = iam_client.get_role(RoleName=WORKER_ROLE_NAME)
        role_arn = role_resp["Role"]["Arn"]
        print(f"Worker IAM role exists: {role_arn}")
    except iam_client.exceptions.NoSuchEntityException:
        role_resp = iam_client.create_role(
            RoleName=WORKER_ROLE_NAME,
            AssumeRolePolicyDocument=json.dumps(trust_policy),
            Description="Least-privilege role for WarmHands SQS dispatch worker Lambda",
        )
        role_arn = role_resp["Role"]["Arn"]
        role_created = True
        print(f"Created Worker IAM role: {role_arn}")

    iam_client.attach_role_policy(
        RoleName=WORKER_ROLE_NAME,
        PolicyArn="arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole",
    )

    worker_policy = {
        "Version": "2012-10-17",
        "Statement": [
            {
                "Sid": "SQSConsumeMainQueue",
                "Effect": "Allow",
                "Action": [
                    "sqs:ReceiveMessage",
                    "sqs:DeleteMessage",
                    "sqs:GetQueueAttributes",
                    "sqs:ChangeMessageVisibility",
                ],
                "Resource": main_queue_arn,
            },
            {
                "Sid": "SNSPublishAndSubscribeAlerts",
                "Effect": "Allow",
                "Action": ["sns:Publish", "sns:Subscribe"],
                "Resource": sns_topic_arn,
            },
            {
                "Sid": "PollyAndTranslateAccess",
                "Effect": "Allow",
                "Action": [
                    "polly:SynthesizeSpeech",
                    "translate:TranslateText",
                    "comprehend:DetectDominantLanguage",
                ],
                "Resource": "*",
            },
            {
                "Sid": "DynamoDBDispatchesAuditReadWrite",
                "Effect": "Allow",
                "Action": [
                    "dynamodb:GetItem",
                    "dynamodb:PutItem",
                    "dynamodb:UpdateItem",
                ],
                "Resource": worker_table_arns,
            },
        ],
    }

    iam_client.put_role_policy(
        RoleName=WORKER_ROLE_NAME,
        PolicyName="WarmHands-Worker-Permissions",
        PolicyDocument=json.dumps(worker_policy),
    )
    print("Attached least-privilege IAM policy to Worker role.")

    if role_created:
        print("Waiting 10s for Worker IAM role propagation...")
        time.sleep(10)

    return role_arn


def build_single_file_zip(src_file: Path, arcname: str) -> bytes:
    """Package a single Python module into an in-memory zip archive."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.write(src_file, arcname=arcname)
    return buf.getvalue()


def ensure_lambda(
    lambda_client: boto3.client,
    role_arn: str,
    sns_topic_arn: str,
    sqs_queue_url: str,
    sqs_dlq_url: str,
    lambda_file: Path,
    telegram_configured: bool = False,
) -> str:
    """Create or update the Python 3.12 API Lambda function."""
    zip_bytes = build_single_file_zip(lambda_file, "lambda_function.py")

    # Preserve existing HANDOFF_SECRET or generate a cryptographically strong one at deploy time
    handoff_secret = ""
    fn_exists = False
    try:
        cfg = lambda_client.get_function_configuration(FunctionName=LAMBDA_NAME)
        fn_exists = True
        handoff_secret = (
            cfg.get("Environment", {}).get("Variables", {}).get("HANDOFF_SECRET", "")
        )
    except lambda_client.exceptions.ResourceNotFoundException:
        fn_exists = False

    if not handoff_secret:
        handoff_secret = secrets.token_hex(32)

    env_vars = {
        "AWS_REGION_NAME": REGION,
        "BUCKET_NAME": BUCKET_NAME,
        "PLEDGES_TABLE": PLEDGES_TABLE,
        "SHELTERS_TABLE": SHELTERS_TABLE,
        "DISPATCHES_TABLE": DISPATCHES_TABLE,
        "AUDIT_TABLE": AUDIT_TABLE,
        "SNS_TOPIC_ARN": sns_topic_arn,
        "SQS_QUEUE_URL": sqs_queue_url,
        "SQS_DLQ_URL": sqs_dlq_url,
        "WORKER_LAMBDA_NAME": WORKER_LAMBDA_NAME,
        "HANDOFF_SECRET": handoff_secret,
        "TELEGRAM_CONFIGURED": "true" if telegram_configured else "false",
    }

    if fn_exists:
        lambda_client.update_function_code(FunctionName=LAMBDA_NAME, ZipFile=zip_bytes)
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
        print(f"Updated API Lambda function: {fn_arn}")
    else:
        for attempt in range(4):
            try:
                resp = lambda_client.create_function(
                    FunctionName=LAMBDA_NAME,
                    Runtime="python3.12",
                    Role=role_arn,
                    Handler="lambda_function.lambda_handler",
                    Code={"ZipFile": zip_bytes},
                    Timeout=30,
                    MemorySize=1024,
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
        print(f"Created API Lambda function: {fn_arn}")

    return fn_arn


def ensure_worker_lambda(
    lambda_client: boto3.client,
    worker_role_arn: str,
    sns_topic_arn: str,
    main_queue_arn: str,
    worker_file: Path,
) -> tuple[str, bool]:
    """Create or update SQS worker Lambda and wire Event Source Mapping."""
    zip_bytes = build_single_file_zip(worker_file, "worker_lambda.py")
    # Preserve existing optional TELEGRAM_* env vars if already configured out-of-band
    existing_worker_env: dict[str, str] = {}
    try:
        wcfg = lambda_client.get_function_configuration(FunctionName=WORKER_LAMBDA_NAME)
        existing_worker_env = wcfg.get("Environment", {}).get("Variables", {}) or {}
    except lambda_client.exceptions.ResourceNotFoundException:
        existing_worker_env = {}

    env_vars = {
        "AWS_REGION_NAME": REGION,
        "DISPATCHES_TABLE": DISPATCHES_TABLE,
        "AUDIT_TABLE": AUDIT_TABLE,
        "SNS_TOPIC_ARN": sns_topic_arn,
        "TELEGRAM_BOT_TOKEN": existing_worker_env.get("TELEGRAM_BOT_TOKEN", ""),
        "TELEGRAM_CHAT_ID": existing_worker_env.get("TELEGRAM_CHAT_ID", ""),
    }

    try:
        lambda_client.get_function(FunctionName=WORKER_LAMBDA_NAME)
        lambda_client.update_function_code(
            FunctionName=WORKER_LAMBDA_NAME, ZipFile=zip_bytes
        )
        waiter = lambda_client.get_waiter("function_updated_v2")
        waiter.wait(FunctionName=WORKER_LAMBDA_NAME)
        resp = lambda_client.update_function_configuration(
            FunctionName=WORKER_LAMBDA_NAME,
            Role=worker_role_arn,
            Runtime="python3.12",
            Handler="worker_lambda.lambda_handler",
            Timeout=5,
            MemorySize=256,
            Environment={"Variables": env_vars},
        )
        waiter.wait(FunctionName=WORKER_LAMBDA_NAME)
        worker_arn = resp["FunctionArn"]
        print(f"Updated Worker Lambda: {worker_arn}")
    except lambda_client.exceptions.ResourceNotFoundException:
        for attempt in range(4):
            try:
                resp = lambda_client.create_function(
                    FunctionName=WORKER_LAMBDA_NAME,
                    Runtime="python3.12",
                    Role=worker_role_arn,
                    Handler="worker_lambda.lambda_handler",
                    Code={"ZipFile": zip_bytes},
                    Timeout=5,
                    MemorySize=256,
                    Environment={"Variables": env_vars},
                    Description="WarmHands SQS to SNS async dispatch worker",
                )
                break
            except ClientError as exc:
                if "cannot be assumed" in str(exc) and attempt < 3:
                    time.sleep(5)
                    continue
                raise
        waiter = lambda_client.get_waiter("function_active_v2")
        waiter.wait(FunctionName=WORKER_LAMBDA_NAME)
        worker_arn = resp["FunctionArn"]
        print(f"Created Worker Lambda: {worker_arn}")

    mappings = lambda_client.list_event_source_mappings(
        FunctionName=WORKER_LAMBDA_NAME, EventSourceArn=main_queue_arn
    ).get("EventSourceMappings", [])
    if mappings:
        uuid_map = mappings[0]["UUID"]
        lambda_client.update_event_source_mapping(
            UUID=uuid_map,
            BatchSize=5,
            Enabled=True,
            FunctionResponseTypes=["ReportBatchItemFailures"],
        )
        print(f"Updated SQS Event Source Mapping: {uuid_map}")
    else:
        esm = lambda_client.create_event_source_mapping(
            EventSourceArn=main_queue_arn,
            FunctionName=WORKER_LAMBDA_NAME,
            BatchSize=5,
            Enabled=True,
            FunctionResponseTypes=["ReportBatchItemFailures"],
        )
        print(f"Created SQS Event Source Mapping: {esm['UUID']}")

    return worker_arn, bool(
        env_vars["TELEGRAM_BOT_TOKEN"] and env_vars["TELEGRAM_CHAT_ID"]
    )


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
        apigw_client.update_api(ApiId=api_id, CorsConfiguration=cors_config)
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
        "POST /dispatches/{id}/simulate-timeout",
        "POST /reset",
        "POST /stress-test",
        "POST /queue-test-dlq",
        "POST /queue-purge",
        "POST /handoff/confirm",
        "POST /outreach",
        "POST /outreach/{id}/assign",
        "POST /voice-brief",
        "POST /translate",
        "POST /alerts/subscribe",
        "GET /dashboard",
        "GET /outreach",
        "GET /audit/verify",
        "GET /queue-health",
        "GET /handoff",
        "GET /safety-mode",
        "POST /safety-mode",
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


def ensure_eventbridge_sweep(
    events_client: boto3.client,
    lambda_client: boto3.client,
    lambda_arn: str,
) -> str:
    """Ensure enabled 5-minute EventBridge scheduled rule for ghost-volunteer claim expiration sweep."""
    rule_resp = events_client.put_rule(
        Name=ESCALATION_RULE_NAME,
        ScheduleExpression="rate(5 minutes)",
        State="ENABLED",
        Description="WarmHands 5-minute sweep releasing expired CLAIMED volunteer pickups",
    )
    rule_arn = rule_resp["RuleArn"]
    events_client.put_targets(
        Rule=ESCALATION_RULE_NAME,
        Targets=[
            {
                "Id": "WarmHandsEscalationSweepTarget",
                "Arn": lambda_arn,
                "Input": json.dumps({"source": "warmhands.escalation.sweep"}),
            }
        ],
    )
    try:
        lambda_client.add_permission(
            FunctionName=LAMBDA_NAME,
            StatementId="AllowEventBridgeEscalationSweep",
            Action="lambda:InvokeFunction",
            Principal="events.amazonaws.com",
            SourceArn=rule_arn,
        )
    except lambda_client.exceptions.ResourceConflictException:
        pass
    print(f"EventBridge 5-min sweep rule ready (ENABLED): {rule_arn}")
    return rule_arn


def provision_all() -> dict[str, str]:
    """Provision all AWS resources and write outputs JSON + frontend/.env.local."""
    session = boto3.Session(region_name=REGION)
    s3_client = session.client("s3")
    ddb_client = session.client("dynamodb")
    sns_client = session.client("sns")
    sqs_client = session.client("sqs")
    iam_client = session.client("iam")
    lambda_client = session.client("lambda")
    apigw_client = session.client("apigatewayv2")
    events_client = session.client("events")

    bucket = ensure_s3_bucket(s3_client)
    pledges_arn = ensure_dynamodb_table(ddb_client, PLEDGES_TABLE, "pledgeId")
    shelters_arn = ensure_dynamodb_table(ddb_client, SHELTERS_TABLE, "shelterId")
    dispatches_arn = ensure_dynamodb_table(ddb_client, DISPATCHES_TABLE, "dispatchId")
    audit_arn = ensure_dynamodb_table(ddb_client, AUDIT_TABLE, "auditId")
    sns_topic_arn = ensure_sns_topic(sns_client)
    q_url, q_arn, dlq_url, dlq_arn = ensure_sqs_queues(sqs_client)

    role_arn = ensure_iam_role(
        iam_client,
        sns_topic_arn=sns_topic_arn,
        table_arns=[pledges_arn, shelters_arn, dispatches_arn, audit_arn],
        queue_arns=[q_arn, dlq_arn],
    )
    worker_role_arn = ensure_worker_iam_role(
        iam_client,
        sns_topic_arn=sns_topic_arn,
        worker_table_arns=[dispatches_arn, audit_arn],
        main_queue_arn=q_arn,
    )

    backend_dir = Path(__file__).resolve().parent
    lambda_file = backend_dir / "lambda_function.py"
    worker_file = backend_dir / "worker_lambda.py"

    worker_arn, tg_configured = ensure_worker_lambda(
        lambda_client, worker_role_arn, sns_topic_arn, q_arn, worker_file
    )
    lambda_arn = ensure_lambda(
        lambda_client,
        role_arn,
        sns_topic_arn,
        q_url,
        dlq_url,
        lambda_file,
        telegram_configured=tg_configured,
    )
    api_id, api_endpoint = ensure_http_api(apigw_client, lambda_client, lambda_arn)
    escalation_rule_arn = ensure_eventbridge_sweep(events_client, lambda_client, lambda_arn)

    outputs_path = backend_dir / "deploy_outputs.json"
    existing_out = {}
    if outputs_path.exists():
        existing_out = json.loads(outputs_path.read_text(encoding="utf-8"))

    outputs = {
        **existing_out,
        "region": REGION,
        "accountId": ACCOUNT_ID,
        "bucketName": bucket,
        "pledgesTable": PLEDGES_TABLE,
        "sheltersTable": SHELTERS_TABLE,
        "dispatchesTable": DISPATCHES_TABLE,
        "auditTable": AUDIT_TABLE,
        "snsTopicArn": sns_topic_arn,
        "sqsQueueUrl": q_url,
        "sqsQueueArn": q_arn,
        "sqsDlqUrl": dlq_url,
        "sqsDlqArn": dlq_arn,
        "roleArn": role_arn,
        "workerRoleArn": worker_role_arn,
        "lambdaArn": lambda_arn,
        "workerLambdaArn": worker_arn,
        "apiId": api_id,
        "apiUrl": api_endpoint,
        "escalationRuleName": ESCALATION_RULE_NAME,
        "escalationRuleArn": escalation_rule_arn,
    }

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
