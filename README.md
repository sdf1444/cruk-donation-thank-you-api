# CRUK Node.js Recruitment Assignment

## Donation thank-you service

A TypeScript API records donations and publishes a thank-you event when a user has made at least two unique donations. The implementation assumes one thank-you per user, not one per donation. A donation ID is unique per user; retrying the same ID does not add another donation.

The service attempts to publish once the threshold is reached. The claim and SNS publish are separate operations, so delivery is not guaranteed; see [Limitations](#limitations-and-future-work).

## Setup and local checks

Prerequisites: Node.js 24 and npm 11. From the repository root, run:

```powershell
npm ci
npm run build
npm test
npx cdk synth
```

The tests use mocked AWS clients; they do not call AWS. The CDK test and `cdk synth` bundle the Lambda locally with `esbuild`. Synthesis generates a CloudFormation template in `cdk.out`; it does not deploy the stack. There is no local HTTP server or `.env` file required for these checks.

To see the first donation, second donation and duplicate responses locally, run:

```powershell
npm run demo
```

This is a fixed simulation using mocked AWS responses, not a local HTTP server or a real DynamoDB or SNS connection. The third request repeats `D2`; each run starts from the same simulated state.

GitHub Actions runs these checks on pushes and pull requests. Dependabot opens dependency update pull requests for review.

## API

`POST /donations` accepts a JSON object:

```json
{
  "userId": "U1",
  "donationId": "D1"
}
```

Both fields must be non-empty strings. Surrounding whitespace is trimmed. After trimming, `userId` must be at most 2,048 UTF-8 bytes and `donationId` at most 1,015 UTF-8 bytes, allowing for the stored key's `DONATION#` prefix. For example, a successful first donation returns HTTP `201`:

```json
{
  "donationCount": 1,
  "duplicate": false,
  "thankYouSent": false,
  "requestId": "example-request-id"
}
```

`donationCount` is the user's current count. `duplicate` indicates whether this donation ID was already recorded for that user. `thankYouSent` means this request successfully published the event to SNS, not that a subscriber delivered a message. `requestId` identifies the API Gateway request.

The second unique donation normally returns `201` with `donationCount: 2` and `thankYouSent: true`. A duplicate returns `200`. An eligible duplicate can still publish if an earlier attempt recorded the donation but failed before claiming the thank-you. Invalid JSON, a non-object body, or missing, blank, non-string or oversized IDs return `400`; unexpected service errors return `500` with a generic error and request ID.

The handler also responds with `405` for unsupported methods if invoked directly. The deployed API Gateway route is configured only for `POST /donations`, so other routes or methods are handled by API Gateway.

Authentication and authorization are out of scope, as stated in the assignment FAQ below. The API is unauthenticated and is not intended for production use without additional access controls.

## Design and deployment

API Gateway routes requests to a Node.js Lambda. The Lambda validates input, logs structured JSON and calls the donation service. DynamoDB stores each donation and a conditional thank-you claim; the claim prevents concurrent requests from normally publishing more than one thank-you per user. SNS receives a JSON event containing the user ID, donation count and thank-you message.

Example SNS message:

```json
{
  "type": "donor-thank-you",
  "userId": "U1",
  "donationCount": 2,
  "message": "Thank you for your continued support!"
}
```

The CDK stack defines the API, Lambda, DynamoDB table, SNS topic and the Lambda's required permissions and environment variables. The topic has **no subscriber**: a subscriber or downstream service must be configured to actually deliver a message to the donor.

The stack has been synthesized but not deployed because no AWS account is available. To deploy later, configure AWS credentials and a region with appropriate permissions, then bootstrap the target account and region if needed and deploy:

```powershell
npx cdk bootstrap
npx cdk deploy
```

After deployment, the `DonationsApiUrl` output is the API base URL. For example, replace `<api-url>` with that output:

```powershell
Invoke-RestMethod -Method Post -Uri "<api-url>/donations" -ContentType "application/json" -Body '{"userId":"U1","donationId":"D1"}'
```

Configure an SNS subscriber and its delivery destination separately. AWS resources can incur charges. The DynamoDB table uses a retain policy and is not automatically deleted when the stack is destroyed.

## Limitations and future work

The following work is not implemented. Before production, prioritize:

1. **Donor delivery:** Add a subscriber that securely looks up the recipient and delivers the thank-you. SNS accepting the event does not prove delivery to the donor.
2. **Reliable notifications:** The claim is currently written before publishing. If publishing fails or the Lambda stops after the claim, retries will not publish and the notification can be lost. Use a transactional outbox and retrying worker, make downstream processing idempotent, and handle exhausted retries with a dead-letter queue and a recovery process.
3. **Monitoring:** Track API errors and latency, failed publishes and deliveries, and retry or dead-letter backlog. Add alerts and a runbook for investigation and recovery.
4. **Security:** Add authentication, authorization and rate limiting. Protect donor data, keep permissions scoped and avoid logging sensitive information.
5. **AWS verification:** Add integration tests in an isolated AWS environment and a deployment smoke test covering the API, persistence and notification delivery. Current tests mock AWS responses; the stack has not been deployed.
6. **Scaling:** Counting queries all matching donation items, so cost and latency grow with the number of donations. If needed, use a transactionally maintained counter and test concurrent updates.

---

**Note - for the Python version of this exercise please click [[HERE](https://github.com/CRUKorg/cruk-backend-assignment/tree/python-version)]**

## Functional Requirements

- Build a service in Node.js that can be deployed to AWS.
- The service should expose an API that can be consumed from any client.
- The service should check how many donations a user has made and send them a special thank you message if they make 2 or more donations.

## Output Package Requirements

Please check the specific Output Package requirements for the engineering role you are applying for [HERE](./docs)

### FAQ's

*Any client - what are the clients?*

A client is a consumer of the API (e.g. web app, another backend service, a mobile app, etc). In this case "Any client" means for us, the API can and should be implemented independently of who/what is going to consume it.

*Does this sit behind an API Gateway?*

Whilst this is not strictly required, it’s just one of various solutions on AWS for exposing your API.

*How is authentication performed?*

We are not looking at the implementation of the authentication in the code challenge.

*Will the API receive a token in the header (JWT with authentication service defined)?*

Not necessarily, as per the answer above the authentication is not required for this task.

*Will only certain roles be able to call the API (e.g., AWS IAM Permissions with AWS API Gateway)?*

Again, no authorization or permissions are expected to be set for the coding challenge. We can discuss these things during the F2F interview.

*Will I need to persist donations data in a database?*

Most candidates have used an in-memory store which saves them time to provision and deploy machines/databases. If you want to use a specific data store we don’t have any objection.

*Is there a standardised/preferred method of logging?*

We don’t expect the coding challenge to be production-ready and ship logs anywhere but having basic error handling is considered a minimum requirement. You will definitely get extra points if you handle and log successfully edge-cases and critical paths (e.g. fatal errors).

*In terms of deploying to AWS, should I include a build pipeline or can that be done manually?*

Do it manually, it's a one-time thing.

*Can we implement this using AWS Lambda?*

Absolutely! Show us your AWS skills.
