import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { RecruitmentNodejsTestStack } from '../lib/recruitment-nodejs-test-stack';

test('defines the donation service infrastructure', () => {
  const app = new App();
  const stack = new RecruitmentNodejsTestStack(app, 'TestStack');
  const template = Template.fromStack(stack);

  template.resourceCountIs('AWS::DynamoDB::Table', 1);
  template.resourceCountIs('AWS::SNS::Topic', 1);

  template.hasResourceProperties('AWS::DynamoDB::Table', {
    BillingMode: 'PAY_PER_REQUEST',
    KeySchema: Match.arrayWith([
      { AttributeName: 'userId', KeyType: 'HASH' },
      { AttributeName: 'donationId', KeyType: 'RANGE' },
    ]),
  });

  template.hasResourceProperties('AWS::Lambda::Function', {
    Runtime: 'nodejs24.x',
    Environment: {
      Variables: Match.objectLike({
        DONATIONS_TABLE: Match.anyValue(),
        THANK_YOU_TOPIC_ARN: Match.anyValue(),
      }),
    },
  });

  template.hasResourceProperties('AWS::ApiGatewayV2::Route', {
    RouteKey: 'POST /donations',
  });
});
