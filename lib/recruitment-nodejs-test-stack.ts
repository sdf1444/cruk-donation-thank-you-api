import * as path from 'path';
import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import * as apigatewayv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as sns from 'aws-cdk-lib/aws-sns';
import { Construct } from 'constructs';

export class RecruitmentNodejsTestStack extends Stack {
  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    const donationsTable = new dynamodb.Table(this, 'DonationsTable', {
      partitionKey: {
        name: 'userId',
        type: dynamodb.AttributeType.STRING,
      },
      sortKey: {
        name: 'donationId',
        type: dynamodb.AttributeType.STRING,
      },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const thankYouTopic = new sns.Topic(this, 'ThankYouTopic');

    const donationFunction = new nodejs.NodejsFunction(
      this,
      'DonationFunction',
      {
        entry: path.join(__dirname, '..', 'src', 'lambda.ts'),
        handler: 'handler',
        runtime: lambda.Runtime.NODEJS_24_X,
        timeout: Duration.seconds(10),
        memorySize: 256,
        environment: {
          DONATIONS_TABLE: donationsTable.tableName,
          THANK_YOU_TOPIC_ARN: thankYouTopic.topicArn,
        },
        bundling: {
          minify: true,
          sourceMap: true,
        },
      },
    );

    donationsTable.grant(
      donationFunction,
      'dynamodb:PutItem',
      'dynamodb:Query',
    );
    thankYouTopic.grantPublish(donationFunction);

    const api = new apigatewayv2.HttpApi(this, 'DonationsApi', {
      corsPreflight: {
        allowHeaders: ['content-type'],
        allowMethods: [apigatewayv2.CorsHttpMethod.POST],
        allowOrigins: ['*'],
      },
    });

    api.addRoutes({
      path: '/donations',
      methods: [apigatewayv2.HttpMethod.POST],
      integration: new HttpLambdaIntegration(
        'DonationIntegration',
        donationFunction,
      ),
    });

    new CfnOutput(this, 'DonationsApiUrl', {
      value: api.apiEndpoint,
    });
  }
}
